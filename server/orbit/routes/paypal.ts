import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import {
  type BillingCycle,
  PLAN_BY_CODE,
  type PlanCode,
  getPlanAmountEur,
  normalizeBillingCycle,
  normalizePlanCode,
} from '../../../src/data/plans';
import { getPayPalRuntimeConfig, isProductionEnv } from '../config/security';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import {
  applyPlanToOrganizationInStore,
  loadStore,
  recordAuditLog,
  withStoreTransaction,
} from '../store';

export const paypalRouter = express.Router();

function sanitizePayPalApproveUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'paypal.com' || host.endsWith('.paypal.com')) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function cancelPayPalSubscription(
  subscriptionId: string,
  reason = 'Canceled by organization administrator'
): Promise<{ canceledRemotely: boolean }> {
  const cfg = getPayPalRuntimeConfig();
  if (!cfg.restConfigured || !subscriptionId.trim()) {
    return { canceledRemotely: false };
  }
  const token = await getPayPalAccessToken();
  if (!token) {
    throw new Error('Unable to obtain a PayPal access token for cancellation.');
  }
  const res = await fetch(
    `${cfg.apiBaseUrl}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId.trim())}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason: reason.slice(0, 128) }),
    }
  );
  if (res.status === 204 || res.ok) {
    return { canceledRemotely: true };
  }
  if (res.status === 404 || res.status === 422) {
    return { canceledRemotely: false };
  }
  throw new Error(`PayPal subscription cancel failed (${res.status})`);
}

async function getPayPalAccessToken(): Promise<string | null> {
  const cfg = getPayPalRuntimeConfig();
  if (!cfg.clientId || !cfg.clientSecret) return null;

  const auth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const res = await fetch(`${cfg.apiBaseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) {
    throw new Error(`PayPal OAuth failed (${res.status})`);
  }
  const data = (await res.json()) as { access_token?: string };
  return data.access_token ?? null;
}

async function verifyPayPalWebhookSignature(req: Request): Promise<boolean> {
  const cfg = getPayPalRuntimeConfig();
  const transmissionId = req.headers['paypal-transmission-id'];
  const transmissionTime = req.headers['paypal-transmission-time'];
  const certUrl = req.headers['paypal-cert-url'];
  const authAlgo = req.headers['paypal-auth-algo'];
  const transmissionSig = req.headers['paypal-transmission-sig'];

  const hasSignatureHeaders = Boolean(
    transmissionId && transmissionTime && certUrl && authAlgo && transmissionSig
  );

  if (cfg.webhookSecret) {
    const providedSig = req.headers['x-webhook-signature'];
    if (typeof providedSig === 'string' && providedSig.trim().length > 0) {
      const expected = crypto
        .createHmac('sha256', cfg.webhookSecret)
        .update(JSON.stringify(req.body ?? {}))
        .digest('hex');
      const a = Buffer.from(providedSig.trim(), 'utf8');
      const b = Buffer.from(expected, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return true;
      }
      return false;
    }
  }

  if (isProductionEnv() || cfg.mode === 'live' || (cfg.restConfigured && cfg.webhookId)) {
    if (!cfg.restConfigured || !cfg.webhookId || !hasSignatureHeaders) {
      return false;
    }
    const token = await getPayPalAccessToken();
    if (!token) return false;
    const verifyRes = await fetch(
      `${cfg.apiBaseUrl}/v1/notifications/verify-webhook-signature`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_algo: authAlgo,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSig,
          transmission_time: transmissionTime,
          webhook_id: cfg.webhookId,
          webhook_event: req.body,
        }),
      }
    );
    if (!verifyRes.ok) return false;
    const verifyData = (await verifyRes.json()) as { verification_status?: string };
    return verifyData.verification_status === 'SUCCESS';
  }

  // Non-production sandbox without PayPal webhook credentials: never allow unverified activation/upgrade events
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.id !== 'string' || typeof body.event_type !== 'string') {
    return false;
  }
  if (
    body.event_type === 'BILLING.SUBSCRIPTION.ACTIVATED' ||
    body.event_type === 'PAYMENT.CAPTURE.COMPLETED'
  ) {
    return false;
  }
  return true;
}

paypalRouter.get('/config', (_req, res) => {
  const cfg = getPayPalRuntimeConfig();
  res.json({
    mode: cfg.mode,
    restConfigured: cfg.restConfigured,
    clientId: cfg.clientId,
    currency: 'EUR',
  });
});

paypalRouter.post(
  '/create-order',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const planCode: PlanCode = normalizePlanCode(
      typeof body.planCode === 'string' ? body.planCode : undefined
    );
    const cycle: BillingCycle = normalizeBillingCycle(body.cycle);
    const amountEur = getPlanAmountEur(planCode, cycle);

    if (planCode === 'FREE' || amountEur <= 0) {
      res.status(400).json({ error: 'Select a paid plan (Active Pass or Enterprise M).' });
      return;
    }

    const cfg = getPayPalRuntimeConfig();
    if (cfg.mode === 'live' && !cfg.restConfigured) {
      res.status(503).json({ error: 'PayPal Live is not configured on the server.' });
      return;
    }

    let orderId = `PP-SBX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    let approveUrl: string | null = null;

    if (cfg.restConfigured) {
      const token = await getPayPalAccessToken();
      if (!token) {
        res.status(503).json({ error: 'Unable to obtain a PayPal access token.' });
        return;
      }
      const appBaseUrl = process.env.APP_URL?.trim();
      const orderPayload: Record<string, unknown> = {
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: `${tenantId}:${planCode}:${cycle}`,
            description: `SENSORIUM ${PLAN_BY_CODE[planCode].displayName} (${cycle})`,
            amount: {
              currency_code: 'EUR',
              value: amountEur.toFixed(2),
            },
          },
        ],
      };
      if (appBaseUrl && /^https?:\/\//i.test(appBaseUrl)) {
        orderPayload.application_context = {
          brand_name: 'SENSORIUM CAFM PRO',
          user_action: 'PAY_NOW',
          return_url: appBaseUrl,
          cancel_url: appBaseUrl,
        };
      }
      const ppRes = await fetch(`${cfg.apiBaseUrl}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(orderPayload),
      });
      if (!ppRes.ok) {
        res.status(502).json({ error: 'Error creating PayPal order.' });
        return;
      }
      const ppOrder = (await ppRes.json()) as {
        id?: string;
        links?: Array<{ rel?: string; href?: string }>;
      };
      if (!ppOrder.id) {
        res.status(502).json({ error: 'Missing PayPal order identifier.' });
        return;
      }
      orderId = ppOrder.id;
      const approveLink = Array.isArray(ppOrder.links)
        ? ppOrder.links.find((l) => l.rel === 'approve' || l.rel === 'payer-action')
        : undefined;
      approveUrl = sanitizePayPalApproveUrl(approveLink?.href);
    }

    await withStoreTransaction((state) => {
      state.paypalOrders.unshift({
        orderId,
        tenantId,
        userId: req.auth!.sub,
        planCode,
        cycle,
        amountEur,
        currency: 'EUR',
        status: 'CREATED',
        createdAt: new Date().toISOString(),
      });
      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'PAYPAL_ORDER_CREATED',
        target: `${orderId}:${planCode}:${amountEur}EUR`,
      });
    });

    res.status(201).json({
      orderId,
      planCode,
      cycle,
      amountEur,
      currency: 'EUR',
      mode: cfg.restConfigured ? cfg.mode : 'sandbox-preview',
      requiresApproval: cfg.restConfigured,
      approveUrl,
    });
  })
);

paypalRouter.post(
  '/capture-order',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';

    if (!orderId) {
      res.status(400).json({ error: 'orderId is required.' });
      return;
    }

    const storeSnapshot = await loadStore();
    const orderRecord = storeSnapshot.paypalOrders.find(
      (o) => o.orderId === orderId && o.tenantId === tenantId
    );
    if (!orderRecord) {
      res.status(404).json({ error: 'PayPal order not found for this organization.' });
      return;
    }

    if (orderRecord.status === 'COMPLETED') {
      const existingOrg = storeSnapshot.organizations.find((o) => o.id === tenantId);
      res.json({
        ok: true,
        alreadyCaptured: true,
        organization: existingOrg,
        order: orderRecord,
      });
      return;
    }

    const cfg = getPayPalRuntimeConfig();
    if (cfg.restConfigured) {
      const token = await getPayPalAccessToken();
      if (!token) {
        res.status(503).json({ error: 'PayPal token unavailable.' });
        return;
      }
      const capRes = await fetch(
        `${cfg.apiBaseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );
      if (!capRes.ok) {
        res.status(402).json({
          error:
            'PayPal approval is required before capturing payment. Complete approval on PayPal and retry.',
        });
        return;
      }
      const capData = (await capRes.json()) as {
        status?: string;
        purchase_units?: Array<{
          payments?: {
            captures?: Array<{
              amount?: { currency_code?: string; value?: string };
            }>;
          };
        }>;
      };
      if (capData.status !== 'COMPLETED') {
        res.status(402).json({ error: `Unexpected PayPal status: ${capData.status ?? 'UNKNOWN'}` });
        return;
      }
      const capturedAmount =
        capData.purchase_units?.[0]?.payments?.captures?.[0]?.amount;
      if (capturedAmount) {
        const numericValue = Number(capturedAmount.value);
        if (
          capturedAmount.currency_code !== 'EUR' ||
          !Number.isFinite(numericValue) ||
          numericValue + 0.01 < orderRecord.amountEur
        ) {
          res.status(402).json({
            error: 'Captured PayPal amount or currency does not match the order total.',
          });
          return;
        }
      }
    } else if (cfg.mode === 'live') {
      res.status(503).json({ error: 'PayPal Live is not configured.' });
      return;
    }

    const result = await withStoreTransaction(async (state) => {
      const order = state.paypalOrders.find(
        (o) => o.orderId === orderId && o.tenantId === tenantId
      );
      if (!order) return null;

      order.status = 'COMPLETED';
      order.completedAt = new Date().toISOString();

      const applied = await applyPlanToOrganizationInStore(state, {
        tenantId,
        planCode: order.planCode,
        cycle: order.cycle,
        subscriptionStatus: 'active',
        paypalOrderId: order.orderId,
        amountEur: order.amountEur,
        actorId: req.auth!.sub,
      });

      return { order, org: applied.org };
    });

    if (!result || !result.org) {
      res.status(404).json({ error: 'Organization or order not found.' });
      return;
    }

    res.json({
      ok: true,
      organization: result.org,
      order: result.order,
    });
  })
);

paypalRouter.post(
  '/confirm-subscription',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const subscriptionId =
      typeof body.subscriptionId === 'string' ? body.subscriptionId.trim() : '';
    const planCode: PlanCode = normalizePlanCode(
      typeof body.planCode === 'string' ? body.planCode : undefined
    );
    const cycle: BillingCycle = normalizeBillingCycle(body.cycle);

    if (!subscriptionId) {
      res.status(400).json({ error: 'PayPal subscriptionId is required.' });
      return;
    }

    const cfg = getPayPalRuntimeConfig();
    if (cfg.restConfigured) {
      const token = await getPayPalAccessToken();
      if (!token) {
        res.status(503).json({ error: 'PayPal token unavailable.' });
        return;
      }
      const subRes = await fetch(
        `${cfg.apiBaseUrl}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!subRes.ok) {
        res.status(402).json({ error: 'PayPal subscription not found.' });
        return;
      }
      const subData = (await subRes.json()) as { status?: string; custom_id?: string };
      if (subData.status !== 'ACTIVE' && subData.status !== 'APPROVED') {
        res.status(402).json({ error: `Subscription is not active (${subData.status ?? 'UNKNOWN'}).` });
        return;
      }
      if (
        typeof subData.custom_id === 'string' &&
        subData.custom_id.trim().length > 0 &&
        subData.custom_id.trim() !== tenantId
      ) {
        res.status(403).json({ error: 'PayPal subscription does not belong to this organization.' });
        return;
      }
    } else if (cfg.mode === 'live') {
      res.status(503).json({ error: 'PayPal Live is not configured.' });
      return;
    }

    const amountEur = getPlanAmountEur(planCode, cycle);
    const result = await withStoreTransaction(async (state) => {
      const boundElsewhere = state.organizations.some(
        (o) => o.id !== tenantId && o.paypalSubscriptionId === subscriptionId
      );
      if (boundElsewhere) {
        return { conflict: true as const, org: null };
      }
      const applied = await applyPlanToOrganizationInStore(state, {
        tenantId,
        planCode,
        cycle,
        subscriptionStatus: 'active',
        paypalSubscriptionId: subscriptionId,
        paypalOrderId: `SUB-${subscriptionId}`,
        amountEur,
        actorId: req.auth!.sub,
      });
      return { conflict: false as const, org: applied.org };
    });

    if (result.conflict) {
      res.status(409).json({
        error: 'This PayPal subscription is already linked to another organization.',
      });
      return;
    }

    if (!result.org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    res.json({
      ok: true,
      organization: result.org,
    });
  })
);

export const unifiedPayPalWebhookHandler = asyncHandler(async (req: Request, res: Response) => {
  const signatureOk = await verifyPayPalWebhookSignature(req);
  if (!signatureOk) {
    res.status(401).json({ error: 'Invalid or missing PayPal webhook signature.' });
    return;
  }

  const event = (req.body ?? {}) as {
    id?: string;
    event_type?: string;
    resource?: {
      id?: string;
      custom_id?: string;
      billing_agreement_id?: string;
      plan_code?: string;
      cycle?: BillingCycle;
    };
  };

  const eventId = typeof event.id === 'string' ? event.id.trim() : '';
  const eventType = typeof event.event_type === 'string' ? event.event_type.trim() : '';

  if (!eventId || !eventType) {
    res.status(400).json({ error: 'Invalid PayPal webhook payload.' });
    return;
  }

  const outcome = await withStoreTransaction(async (state) => {
    if (state.processedWebhookEvents.some((e) => e.eventId === eventId)) {
      return { duplicate: true };
    }

    state.processedWebhookEvents.unshift({
      eventId,
      eventType,
      processedAt: new Date().toISOString(),
    });
    if (state.processedWebhookEvents.length > 1000) {
      state.processedWebhookEvents.length = 1000;
    }

    const resData = event.resource ?? {};
    const tenantId =
      (typeof resData.custom_id === 'string' ? resData.custom_id.trim() : '') ||
      state.organizations.find(
        (o) =>
          o.paypalSubscriptionId &&
          (o.paypalSubscriptionId === resData.id ||
            o.paypalSubscriptionId === resData.billing_agreement_id)
      )?.id ||
      '';

    if (!tenantId) {
      return { duplicate: false, ignored: true };
    }

    if (
      eventType === 'BILLING.SUBSCRIPTION.ACTIVATED' ||
      eventType === 'PAYMENT.CAPTURE.COMPLETED'
    ) {
      const targetOrg = state.organizations.find((o) => o.id === tenantId);
      const rawPlanCode =
        typeof resData.plan_code === 'string' && resData.plan_code.trim()
          ? resData.plan_code
          : targetOrg?.planCode;
      if (!rawPlanCode) {
        return { duplicate: false, ignored: true };
      }
      const planCode = normalizePlanCode(rawPlanCode);
      const cycle: BillingCycle = normalizeBillingCycle(
        resData.cycle ?? targetOrg?.subscriptionCycle ?? 'monthly'
      );
      const amountEur = getPlanAmountEur(planCode, cycle);
      await applyPlanToOrganizationInStore(state, {
        tenantId,
        planCode,
        cycle,
        subscriptionStatus: 'active',
        paypalSubscriptionId: resData.id ?? resData.billing_agreement_id ?? null,
        paypalOrderId: `WH-${eventId}`,
        amountEur,
        actorId: 'paypal-webhook',
      });
    } else if (
      eventType === 'BILLING.SUBSCRIPTION.CANCELLED' ||
      eventType === 'BILLING.SUBSCRIPTION.SUSPENDED' ||
      eventType === 'PAYMENT.SALE.DENIED'
    ) {
      const nextStatus =
        eventType === 'PAYMENT.SALE.DENIED' ? 'past_due' : 'canceled';
      await applyPlanToOrganizationInStore(state, {
        tenantId,
        planCode: 'FREE',
        cycle: 'monthly',
        subscriptionStatus: nextStatus,
        actorId: 'paypal-webhook',
      });
    }

    return { duplicate: false, ignored: false };
  });

  res.json({ received: true, ...outcome });
});

paypalRouter.post('/webhook', unifiedPayPalWebhookHandler);

export const billingManageRouter = express.Router();

billingManageRouter.get(
  '/billing/summary',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const org = store.organizations.find((o) => o.id === req.auth!.tenantId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    const invoices = store.invoices.filter((inv) => inv.tenantId === org.id);
    const auditLogs = store.auditLogs
      .filter((log) => log.tenantId === org.id)
      .slice(0, 20);
    res.json({
      organization: org,
      invoices,
      auditLogs,
    });
  })
);

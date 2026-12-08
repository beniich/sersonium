import express from 'express';
import {
  PLAN_CATALOG,
  PLAN_BY_CODE,
  normalizePlanCode,
  planCodeToOrgPlanLabel,
} from '../../../src/data/plans.ts';
import type { Organization } from '../../../src/data/organizations.ts';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/asyncHandler.ts';
import { isPaidSubscriptionExpired } from '../middleware/gates.ts';
import { verifyGoogleIdentity } from '../services/googleAuthVerify.ts';
import { cancelPayPalSubscription } from './paypal.ts';
import {
  applyPlanToOrganizationInStore,
  loadStore,
  recordAuditLog,
  withStoreTransaction,
} from '../store.ts';

export const bridgeRouter = express.Router();

export function syncTrialCounters(org: Organization): Organization {
  if (org.subscriptionStatus === 'trialing' && org.trialEndsAt) {
    const remainingMs = Math.max(0, Date.parse(org.trialEndsAt) - Date.now());
    const days = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
    const remMsAfterDays = remainingMs % (24 * 60 * 60 * 1000);
    const hours =
      remainingMs <= 0 ? 0 : days === 0 ? Math.max(1, Math.ceil(remainingMs / 3600000)) : Math.floor(remMsAfterDays / 3600000);
    return {
      ...org,
      passDaysLeft: days,
      passHoursLeft: hours,
    };
  }
  return org;
}

bridgeRouter.get('/plans', (_req, res) => {
  res.json({ plans: PLAN_CATALOG });
});

bridgeRouter.get(
  '/subscription-status',
  authenticateToken,
  requireTenant,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const rawOrg = store.organizations.find((o) => o.id === req.auth!.tenantId);
    if (!rawOrg) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const org = syncTrialCounters(rawOrg);
    const user = store.users.find((u) => u.id === req.auth!.sub);
    const planCode = normalizePlanCode(org.planCode ?? org.plan);
    const planDef = PLAN_BY_CODE[planCode];
    const status = org.subscriptionStatus ?? 'active';
    const trialExpired =
      status === 'trialing' && org.trialEndsAt ? Date.parse(org.trialEndsAt) <= Date.now() : false;
    const paidExpired = isPaidSubscriptionExpired(org);
    const hasAccess =
      (status === 'active' && !paidExpired) || (status === 'trialing' && !trialExpired);

    const remainingHours =
      status === 'trialing' && org.trialEndsAt
        ? Math.max(0, Math.ceil((Date.parse(org.trialEndsAt) - Date.now()) / 3600000))
        : 0;

    res.json({
      tenantId: org.id,
      planCode,
      planName: planDef.displayName,
      subscriptionStatus: paidExpired ? 'past_due' : status,
      subscriptionCycle: org.subscriptionCycle ?? 'monthly',
      hasAccess,
      subscriptionExpired: paidExpired,
      quotaUsed: org.quotaUsed,
      quotaLimit: org.quotaLimit,
      maxUsers: planDef.maxUsers,
      trialUsed: Boolean(org.trialUsedAt),
      trialType: org.trialType ?? null,
      gmailTrialUsed: Boolean(org.gmailTrialUsedAt),
      gmailTrialEmail: org.gmailTrialEmail ?? null,
      trialEndsAt: org.trialEndsAt ?? null,
      trialRemainingHours: remainingHours,
      passDaysLeft: org.passDaysLeft ?? 0,
      passHoursLeft: org.passHoursLeft ?? 0,
      subscriptionExpiresAt: org.subscriptionExpiresAt ?? null,
      googleConnected: Boolean(user?.googleConnected),
      googleEmail: user?.googleEmail ?? null,
    });
  })
);

bridgeRouter.post(
  '/activate-trial',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;

    const outcome = await withStoreTransaction((state) => {
      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) {
        return { errorStatus: 404 as const, error: 'Organization not found.' };
      }

      if (org.trialUsedAt) {
        return {
          errorStatus: 409 as const,
          error: 'The trial pass has already been used for this organization.',
        };
      }

      const now = Date.now();
      const endsAt = new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString();
      org.planCode = 'PASS';
      org.plan = planCodeToOrgPlanLabel('PASS');
      org.trialUsedAt = new Date(now).toISOString();
      org.trialType = 'discovery_10d';
      org.trialEndsAt = endsAt;
      org.subscriptionStatus = 'trialing';
      org.passDaysLeft = 10;
      org.passHoursLeft = 0;
      org.quotaLimit = Math.max(org.quotaLimit, PLAN_BY_CODE.PRO.quotaLimit);

      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'TRIAL_ACTIVATED',
        target: `10d_until_${endsAt}`,
      });

      return { organization: org };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      organization: syncTrialCounters(outcome.organization),
    });
  })
);

bridgeRouter.post(
  '/activate-gmail-trial',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const googleAccessToken =
      typeof body.googleAccessToken === 'string' ? body.googleAccessToken : undefined;
    const firebaseIdToken =
      typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken : undefined;

    let verifiedEmail: string | null = null;
    if (googleAccessToken || firebaseIdToken) {
      try {
        const verified = await verifyGoogleIdentity({ googleAccessToken, firebaseIdToken });
        verifiedEmail = verified.email;
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : 'Google authentication failed.',
        });
        return;
      }
    }

    const outcome = await withStoreTransaction((state) => {
      const org = state.organizations.find((o) => o.id === tenantId);
      const user = state.users.find((u) => u.id === req.auth!.sub && u.tenantId === tenantId);
      if (!org || !user) {
        return { errorStatus: 404 as const, error: 'Organization or user not found.' };
      }

      const emailToUse =
        verifiedEmail || (user.googleConnected && user.googleEmail ? user.googleEmail.toLowerCase() : null);
      if (!emailToUse) {
        return {
          errorStatus: 400 as const,
          error: 'Sign in with your Gmail account to start the 24-hour trial.',
        };
      }

      if (org.gmailTrialUsedAt) {
        return {
          errorStatus: 409 as const,
          error: 'The 24-hour Gmail trial has already been used for this organization.',
        };
      }

      const gmailUsedElsewhere = state.organizations.some(
        (other) =>
          other.id !== org.id &&
          other.gmailTrialEmail &&
          other.gmailTrialEmail.toLowerCase() === emailToUse
      );
      if (gmailUsedElsewhere) {
        return {
          errorStatus: 409 as const,
          error: 'This Gmail account has already been used for a 24-hour trial.',
        };
      }

      user.googleConnected = true;
      user.googleEmail = emailToUse;

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const endsAt = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();

      org.planCode = 'PASS';
      org.plan = planCodeToOrgPlanLabel('PASS');
      org.subscriptionStatus = 'trialing';
      org.trialType = 'gmail_24h';
      org.trialUsedAt = org.trialUsedAt ?? nowIso;
      org.gmailTrialUsedAt = nowIso;
      org.gmailTrialEmail = emailToUse;
      org.trialEndsAt = endsAt;
      org.passDaysLeft = 0;
      org.passHoursLeft = 24;
      org.quotaLimit = Math.max(org.quotaLimit, PLAN_BY_CODE.PASS.quotaLimit);

      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'GMAIL_TRIAL_24H_ACTIVATED',
        target: `${emailToUse}:until_${endsAt}`,
      });

      return { organization: org, googleEmail: emailToUse };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      organization: syncTrialCounters(outcome.organization),
      googleConnected: true,
      googleEmail: outcome.googleEmail,
      trialDurationHours: 24,
    });
  })
);

bridgeRouter.post(
  '/activate-free',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;

    const outcome = await withStoreTransaction(async (state) => {
      const { org } = await applyPlanToOrganizationInStore(state, {
        tenantId,
        planCode: 'FREE',
        cycle: 'monthly',
        subscriptionStatus: 'active',
        actorId: req.auth!.sub,
      });

      if (!org) {
        return { errorStatus: 404 as const, error: 'Organization not found.' };
      }

      org.passDaysLeft = 0;
      org.passHoursLeft = 0;
      org.trialType = null;
      return { organization: org };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      organization: outcome.organization,
    });
  })
);

bridgeRouter.post(
  '/activate-free-monthly',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;

    const outcome = await withStoreTransaction(async (state) => {
      const { org } = await applyPlanToOrganizationInStore(state, {
        tenantId,
        planCode: 'FREE_MONTHLY',
        cycle: 'monthly',
        subscriptionStatus: 'active',
        actorId: req.auth!.sub,
      });

      if (!org) {
        return { errorStatus: 404 as const, error: 'Organization not found.' };
      }

      org.passDaysLeft = 30;
      org.passHoursLeft = 0;
      org.quotaLimit = 0;
      org.quotaUsed = 0;
      org.trialType = '1-month-free-no-ai';
      return { organization: org };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      organization: outcome.organization,
    });
  })
);

bridgeRouter.post(
  '/cancel-subscription',
  authenticateToken,
  requireTenant,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;

    const currentStore = await loadStore();
    const existingOrg = currentStore.organizations.find((o) => o.id === tenantId);
    if (!existingOrg) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    let canceledRemotely = false;
    if (existingOrg.paypalSubscriptionId) {
      try {
        const ppCancel = await cancelPayPalSubscription(
          existingOrg.paypalSubscriptionId,
          `Canceled by ${req.auth!.email ?? req.auth!.sub}`
        );
        canceledRemotely = ppCancel.canceledRemotely;
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to cancel recurring PayPal subscription.',
        });
        return;
      }
    }

    const outcome = await withStoreTransaction((state) => {
      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) {
        return { errorStatus: 404 as const, error: 'Organization not found.' };
      }

      org.subscriptionStatus = 'canceled';
      org.passDaysLeft = 0;
      org.passHoursLeft = 0;
      org.quotaLimit = 0;
      org.paypalSubscriptionId = null;
      org.subscriptionExpiresAt = new Date().toISOString();

      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'SUBSCRIPTION_CANCELED',
        target: `${org.planCode ?? org.plan}${canceledRemotely ? ':paypal_canceled' : ''}`,
      });

      return { organization: org };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      canceledRemotely,
      organization: outcome.organization,
    });
  })
);

bridgeRouter.post(
  '/verify-license',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const licenseKey = typeof body.licenseKey === 'string' ? body.licenseKey.trim() : '';
    if (!licenseKey) {
      res.status(400).json({ error: 'License key is required.' });
      return;
    }

    const store = await loadStore();
    const org = store.organizations.find((o) => o.id === req.auth!.tenantId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const validFormat = /^SENS-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(licenseKey);
    res.json({
      valid: validFormat && (org.subscriptionStatus ?? 'active') !== 'canceled',
      tenantId: org.id,
      planCode: normalizePlanCode(org.planCode ?? org.plan),
    });
  })
);


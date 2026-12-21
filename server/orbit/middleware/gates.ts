import type { NextFunction, Response } from 'express';
import { isProductionEnv } from '../config/security';
import { PLAN_BY_CODE, type PlanCode, normalizePlanCode } from '../../../src/data/plans';
import type { Organization } from '../../../src/data/organizations';
import { loadStore } from '../store';
import type { AuthenticatedRequest } from './auth';

export function getTierRank(planCode: PlanCode): number {
  return PLAN_BY_CODE[planCode]?.tierRank ?? 0;
}

export function isPaidSubscriptionExpired(org: Organization): boolean {
  const status = org.subscriptionStatus ?? 'active';
  if (status !== 'active' || !org.subscriptionExpiresAt) return false;
  const planCode = normalizePlanCode(org.planCode ?? org.plan);
  if (planCode === 'FREE') return false;
  const parsed = Date.parse(org.subscriptionExpiresAt);
  return Number.isFinite(parsed) && parsed <= Date.now();
}

export function validateActiveOrgSubscription(
  org: Organization,
  context: 'workspace' | 'agent' = 'workspace'
): { ok: true } | { ok: false; status: 402; code: string; error: string } {
  const status = org.subscriptionStatus ?? 'active';
  if (status === 'pending' || status === 'inactive') {
    return {
      ok: false,
      status: 402,
      code: 'SUBSCRIPTION_REQUIRED',
      error:
        context === 'agent'
          ? 'An active subscription or 24h Gmail trial is required to execute agents.'
          : 'An active subscription or Discovery Pass is required to access this workspace.',
    };
  }
  if (status === 'past_due' || status === 'canceled') {
    return {
      ok: false,
      status: 402,
      code: 'SUBSCRIPTION_INACTIVE',
      error:
        context === 'agent'
          ? 'Subscription inactive. Update your billing to execute agents.'
          : 'Subscription suspended or expired. Please renew your plan.',
    };
  }
  if (org.trialEndsAt && status === 'trialing' && Date.parse(org.trialEndsAt) <= Date.now()) {
    return {
      ok: false,
      status: 402,
      code: 'TRIAL_EXPIRED',
      error:
        org.trialType === 'gmail_24h'
          ? 'Your 24-hour Gmail trial has expired. Choose a subscription plan to continue.'
          : 'Your 10-Day Discovery Pass has expired. Upgrade to a paid plan.',
    };
  }
  if (isPaidSubscriptionExpired(org)) {
    return {
      ok: false,
      status: 402,
      code: 'SUBSCRIPTION_EXPIRED',
      error:
        context === 'agent'
          ? 'Your subscription period has expired. Please renew your plan to execute agents.'
          : 'Your subscription period has expired. Please renew your plan to continue.',
    };
  }
  return { ok: true };
}

export async function requireActiveSubscription(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(403).json({ error: 'Organization context is required.' });
    return;
  }

  try {
    const store = await loadStore();
    const org = store.organizations.find((o) => o.id === tenantId);
    if (!org) {
      res.status(403).json({ error: 'Organization not found.' });
      return;
    }

    const check = validateActiveOrgSubscription(org, 'workspace');
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, code: check.code });
      return;
    }

    next();
  } catch {
    res.status(503).json({
      error: 'Subscription verification unavailable (fail-closed).',
      code: 'SERVICE_UNAVAILABLE',
    });
  }
}

export function requirePlanTier(minPlan: PlanCode) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const tenantId = req.auth?.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: 'Organization context is required.' });
      return;
    }
    try {
      const store = await loadStore();
      const org = store.organizations.find((o) => o.id === tenantId);
      if (!org) {
        res.status(403).json({ error: 'Organization not found.' });
        return;
      }

      const check = validateActiveOrgSubscription(org, 'workspace');
      if (!check.ok) {
        res.status(check.status).json({
          error: check.error,
          code: check.code,
        });
        return;
      }

      const status = org.subscriptionStatus ?? 'active';
      const effectiveCode =
        status === 'trialing'
          ? 'PRO'
          : normalizePlanCode(org.planCode ?? org.plan);

      if (getTierRank(effectiveCode) < getTierRank(minPlan)) {
        res.status(402).json({
          error: `The ${minPlan} plan or higher is required for this feature.`,
          code: 'PLAN_UPGRADE_REQUIRED',
          requiredPlan: minPlan,
          currentPlan: effectiveCode,
        });
        return;
      }

      next();
    } catch {
      if (isProductionEnv()) {
        res.status(503).json({
          error: 'Subscription verification unavailable (fail-closed).',
          code: 'SERVICE_UNAVAILABLE',
        });
        return;
      }
      res.status(503).json({
        error: 'Error verifying subscription plan.',
        code: 'SERVICE_UNAVAILABLE',
      });
    }
  };
}

export async function requireTokenQuota(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const tenantId = req.auth?.tenantId;
  if (!tenantId) {
    res.status(403).json({ error: 'Organization context is required.' });
    return;
  }

  try {
    const store = await loadStore();
    const org = store.organizations.find((o) => o.id === tenantId);
    if (!org) {
      res.status(403).json({ error: 'Organization not found.' });
      return;
    }

    const status = org.subscriptionStatus ?? 'active';
    if (status === 'pending' || status === 'inactive') {
      res.status(402).json({
        error: 'An active subscription or 24h Gmail trial is required to execute agents.',
        code: 'SUBSCRIPTION_REQUIRED',
      });
      return;
    }
    if (status === 'past_due' || status === 'canceled') {
      res.status(402).json({
        error: 'Subscription inactive. Update your billing to execute agents.',
        code: 'SUBSCRIPTION_INACTIVE',
      });
      return;
    }

    if (org.trialEndsAt && status === 'trialing' && Date.parse(org.trialEndsAt) <= Date.now()) {
      res.status(402).json({
        error:
          org.trialType === 'gmail_24h'
            ? 'Your 24-hour Gmail trial has expired. Choose a subscription plan to continue.'
            : 'Your 10-Day Discovery Pass has expired. Upgrade to a paid plan.',
        code: 'TRIAL_EXPIRED',
      });
      return;
    }

    if (isPaidSubscriptionExpired(org)) {
      res.status(402).json({
        error: 'Your subscription period has expired. Please renew your plan to execute agents.',
        code: 'SUBSCRIPTION_EXPIRED',
      });
      return;
    }

    if (org.quotaUsed >= org.quotaLimit) {
      res.status(402).json({
        error: `Execution quota reached (${org.quotaUsed}/${org.quotaLimit}). Upgrade your plan.`,
        code: 'QUOTA_EXCEEDED',
        quotaUsed: org.quotaUsed,
        quotaLimit: org.quotaLimit,
      });
      return;
    }

    next();
  } catch {
    res.status(503).json({
      error: 'Quota check temporarily unavailable (fail-closed).',
      code: 'SERVICE_UNAVAILABLE',
    });
  }
}

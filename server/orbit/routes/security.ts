import express from 'express';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
  requireUemApiKey,
} from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { requireActiveSubscription } from '../middleware/gates';
import { loadStore, recordAuditLog, withStoreTransaction } from '../store';

export const securityRouter = express.Router();

securityRouter.get(
  '/waf/status',
  authenticateToken,
  requireTenant,
  requireActiveSubscription,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const policy = store.securityPolicies.find((p) => p.tenantId === req.auth!.tenantId) ?? {
      tenantId: req.auth!.tenantId,
      zeroTrustEnforced: true,
      mfaRequired: false,
      wafMode: 'blocking' as const,
      updatedAt: new Date().toISOString(),
    };
    res.json({ policy });
  })
);

securityRouter.patch(
  '/waf/rules/:ruleId',
  authenticateToken,
  requireTenant,
  requireActiveSubscription,
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const wafMode = body.wafMode === 'monitoring' ? 'monitoring' : 'blocking';

    const policy = await withStoreTransaction((state) => {
      let current = state.securityPolicies.find((p) => p.tenantId === req.auth!.tenantId);
      if (!current) {
        current = {
          tenantId: req.auth!.tenantId,
          zeroTrustEnforced: true,
          mfaRequired: false,
          wafMode,
          updatedAt: new Date().toISOString(),
        };
        state.securityPolicies.push(current);
      } else {
        current.wafMode = wafMode;
        current.updatedAt = new Date().toISOString();
      }
      recordAuditLog(state, {
        tenantId: req.auth!.tenantId,
        actorId: req.auth!.sub,
        action: 'WAF_RULE_UPDATED',
        target: `${req.params.ruleId}:${wafMode}`,
      });
      return current;
    });

    res.json({ ok: true, ruleId: req.params.ruleId, policy });
  })
);

securityRouter.post(
  '/uem/telemetry',
  requireUemApiKey,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!deviceId) {
      res.status(400).json({ error: 'deviceId is required.' });
      return;
    }
    res.json({ accepted: true, deviceId, receivedAt: new Date().toISOString() });
  })
);

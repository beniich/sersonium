import express from 'express';
import { PLAN_BY_CODE, normalizePlanCode } from '../../../src/data/plans.ts';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireRole,
  requireTenant,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/asyncHandler.ts';
import { type MemberRole } from '../services/jwt.ts';
import { generateRandomToken, hashToken } from '../services/password.ts';
import { loadStore, recordAuditLog, toPublicMember, withStoreTransaction } from '../store.ts';

export const iamRouter = express.Router();

iamRouter.use(authenticateToken, requireTenant);

iamRouter.get(
  '/members',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const store = await loadStore();
    const org = store.organizations.find((o) => o.id === tenantId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const members = store.users
      .filter((u) => u.tenantId === tenantId && u.isActive)
      .map(toPublicMember);
    const pendingInvitations = store.invitations
      .filter(
        (inv) =>
          inv.tenantId === tenantId &&
          inv.acceptedAt === null &&
          Date.parse(inv.expiresAt) > Date.now()
      )
      .map((inv) => ({
        id: inv.id,
        name: inv.name,
        email: inv.email,
        role: inv.role,
        expiresAt: inv.expiresAt,
      }));

    const planDef = PLAN_BY_CODE[normalizePlanCode(org.planCode ?? org.plan)];

    res.json({
      members,
      pendingInvitations,
      maxUsers: planDef.maxUsers,
      planCode: planDef.code,
    });
  })
);

iamRouter.post(
  '/invitations',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawRole = typeof body.role === 'string' ? body.role : 'Operator';
    const role: MemberRole =
      rawRole === 'Admin' || rawRole === 'Viewer' || rawRole === 'Operator'
        ? rawRole
        : 'Operator';

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Valid name and email address are required.' });
      return;
    }

    const rawInviteToken = generateRandomToken(16);
    const tokenDigest = hashToken(rawInviteToken);

    const outcome = await withStoreTransaction((state) => {
      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) {
        return { errorStatus: 404 as const, error: 'Organization not found.' };
      }

      const planDef = PLAN_BY_CODE[normalizePlanCode(org.planCode ?? org.plan)];
      const activeUsers = state.users.filter((u) => u.tenantId === tenantId && u.isActive).length;
      const activeInvites = state.invitations.filter(
        (inv) =>
          inv.tenantId === tenantId &&
          inv.acceptedAt === null &&
          Date.parse(inv.expiresAt) > Date.now()
      ).length;

      if (activeUsers + activeInvites >= planDef.maxUsers) {
        return {
          errorStatus: 402 as const,
          error: `User limit of ${planDef.maxUsers} reached for the ${planDef.displayName} plan. Please upgrade your plan.`,
        };
      }

      if (state.users.some((u) => u.tenantId === tenantId && u.email.toLowerCase() === email && u.isActive)) {
        return { errorStatus: 409 as const, error: 'This collaborator already belongs to your organization.' };
      }

      const now = Date.now();
      const invitation = {
        id: `inv-${now}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        name,
        email,
        role,
        tokenHash: tokenDigest,
        expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
        acceptedAt: null,
        invitedById: req.auth!.sub,
        createdAt: new Date(now).toISOString(),
      };
      state.invitations.push(invitation);

      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'IAM_INVITATION_CREATED',
        target: `${email} (${role})`,
      });

      return { invitation };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.status(201).json({
      invitation: {
        id: outcome.invitation.id,
        name: outcome.invitation.name,
        email: outcome.invitation.email,
        role: outcome.invitation.role,
        expiresAt: outcome.invitation.expiresAt,
      },
      invitationToken: rawInviteToken,
    });
  })
);

iamRouter.delete(
  '/invitations/:invitationId',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const invitationId = req.params.invitationId;

    const outcome = await withStoreTransaction((state) => {
      const idx = state.invitations.findIndex(
        (inv) => inv.id === invitationId && inv.tenantId === tenantId && inv.acceptedAt === null
      );
      if (idx === -1) {
        return { errorStatus: 404 as const, error: 'Invitation not found or already accepted.' };
      }

      const [removed] = state.invitations.splice(idx, 1);
      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'IAM_INVITATION_REVOKED',
        target: removed.email,
      });

      return { revokedId: removed.id };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({ ok: true, revokedId: outcome.revokedId });
  })
);

iamRouter.patch(
  '/members/:userId/role',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const targetUserId = req.params.userId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawRole = typeof body.role === 'string' ? body.role : '';
    if (
      rawRole !== 'Owner' &&
      rawRole !== 'Admin' &&
      rawRole !== 'Operator' &&
      rawRole !== 'Viewer'
    ) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }

    const outcome = await withStoreTransaction((state) => {
      const member = state.users.find(
        (u) => u.id === targetUserId && u.tenantId === tenantId && u.isActive
      );
      if (!member) {
        return { errorStatus: 404 as const, error: 'Member not found in this organization.' };
      }

      if ((rawRole === 'Owner' || member.role === 'Owner') && req.auth!.role !== 'Owner') {
        return {
          errorStatus: 403 as const,
          error: 'Only an organization Owner can assign or modify the Owner role.',
        };
      }

      if (member.role === 'Owner' && rawRole !== 'Owner') {
        const ownersCount = state.users.filter(
          (u) => u.tenantId === tenantId && u.isActive && u.role === 'Owner'
        ).length;
        if (ownersCount <= 1) {
          return {
            errorStatus: 400 as const,
            error: 'Cannot demote the sole owner of the organization.',
          };
        }
      }

      member.role = rawRole;
      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'IAM_ROLE_UPDATED',
        target: `${member.email} -> ${rawRole}`,
      });
      return { member: toPublicMember(member) };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({ member: outcome.member });
  })
);

iamRouter.delete(
  '/members/:userId',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const targetUserId = req.params.userId;

    if (targetUserId === req.auth!.sub) {
      res.status(400).json({ error: 'You cannot remove your own active account.' });
      return;
    }

    const outcome = await withStoreTransaction((state) => {
      const member = state.users.find(
        (u) => u.id === targetUserId && u.tenantId === tenantId && u.isActive
      );
      if (!member) {
        return { errorStatus: 404 as const, error: 'Member not found in this organization.' };
      }

      if ((rawRole === 'Owner' || member.role === 'Owner') && req.auth!.role !== 'Owner') {
        return {
          errorStatus: 403 as const,
          error: 'Only an organization Owner can assign or modify the Owner role.',
        };
      }
      if (member.role === 'Owner') {
        return { errorStatus: 403 as const, error: 'The organization owner cannot be removed.' };
      }

      member.isActive = false;
      const org = state.organizations.find((o) => o.id === tenantId);
      if (org) {
        org.membersCount = Math.max(1, org.membersCount - 1);
      }
      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'IAM_MEMBER_REMOVED',
        target: member.email,
      });
      return { removedId: member.id };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    res.json({ ok: true, removedId: outcome.removedId });
  })
);

iamRouter.post(
  '/onboarding',
  requireRole('Owner', 'Admin'),
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tenantId = req.auth!.tenantId;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const organizationName =
      typeof body.organizationName === 'string' ? body.organizationName.trim().slice(0, 80) : '';
    const zeroTrustEnforced =
      typeof body.zeroTrustEnforced === 'boolean' ? body.zeroTrustEnforced : undefined;
    const mfaRequired = typeof body.mfaRequired === 'boolean' ? body.mfaRequired : undefined;

    const result = await withStoreTransaction((state) => {
      const org = state.organizations.find((o) => o.id === tenantId);
      if (!org) return null;
      if (organizationName) {
        org.name = organizationName;
      }

      let policy = state.securityPolicies.find((p) => p.tenantId === tenantId);
      if (!policy) {
        policy = {
          tenantId,
          zeroTrustEnforced: true,
          mfaRequired: false,
          wafMode: 'blocking',
          updatedAt: new Date().toISOString(),
        };
        state.securityPolicies.push(policy);
      }
      if (zeroTrustEnforced !== undefined) policy.zeroTrustEnforced = zeroTrustEnforced;
      if (mfaRequired !== undefined) policy.mfaRequired = mfaRequired;
      policy.updatedAt = new Date().toISOString();

      recordAuditLog(state, {
        tenantId,
        actorId: req.auth!.sub,
        action: 'TENANT_ONBOARDING_UPDATED',
        target: org.name,
      });

      return { organization: org, securityPolicy: policy };
    });

    if (!result) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    res.json(result);
  })
);

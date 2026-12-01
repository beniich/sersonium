import express from 'express';
import { deriveOrgInitials } from '../../../src/utils/organizations.ts';
import { type PlanCode, PLAN_BY_CODE, normalizePlanCode, planCodeToOrgPlanLabel } from '../../../src/data/plans.ts';
import {
  type AuthenticatedRequest,
  authenticateToken,
  csrfProtection,
  requireTenant,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/asyncHandler.ts';
import { rateLimit } from '../middleware/rateLimit.ts';
import {
  type MemberRole,
  issueAccessToken,
  issueCsrfToken,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
  verifyAccessToken,
} from '../services/jwt.ts';
import { verifyGoogleIdentity } from '../services/googleAuthVerify.ts';
import { hashPassword, hashToken, verifyPassword } from '../services/password.ts';
import {
  type StoredUser,
  loadStore,
  recordAuditLog,
  toPublicMember,
  withStoreTransaction,
} from '../store.ts';

export const authRouter = express.Router();

const authRateLimit = rateLimit({
  keyPrefix: 'auth',
  maxRequests: 30,
  windowSeconds: 60,
});

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

authRouter.post(
  '/register',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const organizationName =
      typeof body.organizationName === 'string' ? body.organizationName.trim() : '';
    const invitationToken =
      typeof body.invitationToken === 'string' ? body.invitationToken.trim() : '';
      const requestedPlan: PlanCode = normalizePlanCode(
        typeof body.planCode === 'string' ? body.planCode : 'FREE'
      );
      const requireSubscription = Boolean(body.requireSubscription);

      if (!name || name.length > 80) {
        res.status(400).json({ error: 'Full name is required (1 to 80 characters).' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Invalid work email address.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }
      if (!invitationToken && (!organizationName || organizationName.length > 80)) {
        res.status(400).json({ error: 'Organization name is required.' });
        return;
      }

      const passwordHash = await hashPassword(password);

      const outcome = await withStoreTransaction((state) => {
        const existing = state.users.find((u) => u.email.toLowerCase() === email);
        if (existing) {
          return { errorStatus: 409 as const, error: 'An account already exists with this email.' };
        }

        const nowIso = new Date().toISOString();
        let targetOrg: (typeof state.organizations)[number];
        let assignedRole: MemberRole = 'Owner';

        if (invitationToken) {
          const tokenDigest = hashToken(invitationToken);
          const invite = state.invitations.find((inv) => inv.tokenHash === tokenDigest);
          if (!invite || invite.acceptedAt !== null) {
            return { errorStatus: 400 as const, error: 'Invalid or already used invitation token.' };
          }
          if (Date.parse(invite.expiresAt) <= Date.now()) {
            return { errorStatus: 400 as const, error: 'This invitation token has expired.' };
          }
          if (invite.email.toLowerCase() !== email) {
            return {
              errorStatus: 403 as const,
              error: 'Email address does not match the invitation.',
            };
          }

          const invitedOrg = state.organizations.find((o) => o.id === invite.tenantId);
          if (!invitedOrg) {
            return { errorStatus: 404 as const, error: 'Invitation organization not found.' };
          }

          invite.acceptedAt = nowIso;
          assignedRole = invite.role;
          invitedOrg.membersCount = Math.max(1, (invitedOrg.membersCount ?? 0) + 1);
          targetOrg = invitedOrg;
        } else {
          const planDef = PLAN_BY_CODE[requestedPlan];
          targetOrg = {
            id: `org-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: organizationName,
            initials: deriveOrgInitials(organizationName),
            plan: planCodeToOrgPlanLabel(planDef.code),
            planCode: planDef.code,
            subscriptionStatus: requireSubscription ? 'pending' : 'active',
            subscriptionCycle: 'monthly',
            membersCount: 1,
            quotaUsed: 0,
            quotaLimit: requireSubscription ? 0 : planDef.quotaLimit,
            passDaysLeft: 0,
            passHoursLeft: 0,
            accentTone: 'neutral',
          };
          state.organizations.push(targetOrg);
          state.securityPolicies.push({
            tenantId: targetOrg.id,
            zeroTrustEnforced: true,
            mfaRequired: planDef.code === 'ENTERPRISE',
            wafMode: 'blocking',
            updatedAt: nowIso,
          });
        }

      const newUser: StoredUser = {
        id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId: targetOrg.id,
        name,
        email,
        initials: deriveOrgInitials(name),
        role: assignedRole,
        passwordHash,
        isActive: true,
        googleConnected: false,
        googleEmail: null,
        lastLoginAt: nowIso,
        createdAt: nowIso,
      };
      state.users.push(newUser);

      recordAuditLog(state, {
        tenantId: targetOrg.id,
        actorId: newUser.id,
        action: invitationToken ? 'USER_JOINED_VIA_INVITE' : 'USER_REGISTERED',
        target: newUser.email,
      });

      return { user: newUser, organization: targetOrg };
    });

    if ('error' in outcome && typeof outcome.errorStatus === 'number') {
      res.status(outcome.errorStatus).json({ error: outcome.error });
      return;
    }

    const accessToken = issueAccessToken(outcome.user);
    const { refreshToken } = await issueRefreshToken(outcome.user.id, outcome.organization.id);
    const csrfToken = issueCsrfToken(outcome.user.id);

    res.status(201).json({
      accessToken,
      refreshToken,
      csrfToken,
      user: toPublicMember(outcome.user),
      organization: outcome.organization,
    });
  })
);

authRouter.post(
  '/login',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';

    if (!token && (!email || !password)) {
      res.status(400).json({ error: 'Email and password (or token) are required.' });
      return;
    }

    if (token) {
      res.status(401).json({
        error: 'External token sign-in is not configured. Use email and password.',
      });
      return;
    }

    const store = await loadStore();
    const user = store.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const org = await withStoreTransaction((state) => {
      const targetUser = state.users.find((u) => u.id === user.id);
      if (targetUser) {
        targetUser.lastLoginAt = new Date().toISOString();
      }
      return state.organizations.find((o) => o.id === user.tenantId) ?? null;
    });

    if (!org) {
      res.status(404).json({ error: 'Associated organization not found.' });
      return;
    }

    const accessToken = issueAccessToken(user);
    const { refreshToken } = await issueRefreshToken(user.id, org.id);
    const csrfToken = issueCsrfToken(user.id);

    res.json({
      accessToken,
      refreshToken,
      csrfToken,
      user: toPublicMember(user),
      organization: org,
      googleConnected: Boolean(user.googleConnected),
      googleEmail: user.googleEmail ?? null,
    });
  })
);

authRouter.post(
  '/refresh',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const refreshToken =
      typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '';

    if (!refreshToken) {
      res.status(400).json({ error: 'Missing refresh token.' });
      return;
    }

    const rotated = await rotateRefreshToken(refreshToken);
    if (!rotated.ok) {
      res.status(401).json({
        error:
          rotated.reason === 'reused'
            ? 'Session reuse detected. Please sign in again.'
            : 'Session expired or invalid.',
      });
      return;
    }

    const store = await loadStore();
    const user = store.users.find((u) => u.id === rotated.userId && u.isActive);
    const org = store.organizations.find((o) => o.id === rotated.tenantId);

    if (!user || !org) {
      res.status(401).json({ error: 'User or organization not found.' });
      return;
    }

    const accessToken = issueAccessToken(user);
    const csrfToken = issueCsrfToken(user.id);

    res.json({
      accessToken,
      refreshToken: rotated.nextRefreshToken,
      csrfToken,
      user: toPublicMember(user),
      organization: org,
    });
  })
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const refreshToken =
      typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '';
    if (refreshToken) {
      await revokeRefreshToken(refreshToken);
    }
    res.json({ ok: true });
  })
);

authRouter.get(
  '/me',
  authenticateToken,
  requireTenant,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const store = await loadStore();
    const user = store.users.find((u) => u.id === req.auth!.sub);
    const organization = store.organizations.find((o) => o.id === req.auth!.tenantId);
    if (!user || !organization) {
      res.status(404).json({ error: 'User session not found.' });
      return;
    }
    res.json({
      user: toPublicMember(user),
      organization,
      googleConnected: Boolean(user.googleConnected),
      googleEmail: user.googleEmail ?? null,
    });
  })
);

authRouter.post(
  '/google-link',
  authenticateToken,
  requireTenant,
  csrfProtection,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const connected = Boolean(body.connected);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : null;

    const updated = await withStoreTransaction((state) => {
      const user = state.users.find(
        (u) => u.id === req.auth!.sub && u.tenantId === req.auth!.tenantId
      );
      if (!user) return null;
      user.googleConnected = connected;
      user.googleEmail = connected ? email || user.email : null;
      recordAuditLog(state, {
        tenantId: user.tenantId,
        actorId: user.id,
        action: connected ? 'GOOGLE_LINKED' : 'GOOGLE_UNLINKED',
        target: user.googleEmail ?? 'none',
      });
      return user;
    });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({
      googleConnected: Boolean(updated.googleConnected),
      googleEmail: updated.googleEmail ?? null,
    });
  })
);

authRouter.post(
  '/gmail-trial',
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const googleAccessToken =
      typeof body.googleAccessToken === 'string' ? body.googleAccessToken : undefined;
    const firebaseIdToken =
      typeof body.firebaseIdToken === 'string' ? body.firebaseIdToken : undefined;
    const requestedOrgName =
      typeof body.organizationName === 'string' ? body.organizationName.trim().slice(0, 80) : '';

    let verified;
    try {
      verified = await verifyGoogleIdentity({ googleAccessToken, firebaseIdToken });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Google authentication failed.',
      });
      return;
    }

    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const existingAuth = bearerToken ? verifyAccessToken(bearerToken) : null;

    const outcome = await withStoreTransaction((state) => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      let user = existingAuth
        ? state.users.find(
            (u) => u.id === existingAuth.sub && u.tenantId === existingAuth.tenantId && u.isActive
          )
        : state.users.find((u) => u.email.toLowerCase() === verified.email && u.isActive);

      let org = user
        ? state.organizations.find((o) => o.id === user!.tenantId)
        : undefined;

      if (!user || !org) {
        const orgDisplayName = requestedOrgName || `${verified.name} Workspace`;
        const planDef = PLAN_BY_CODE.PASS;
        org = {
          id: `org-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: orgDisplayName,
          initials: deriveOrgInitials(orgDisplayName),
          plan: planCodeToOrgPlanLabel(planDef.code),
          planCode: planDef.code,
          subscriptionStatus: 'pending',
          subscriptionCycle: 'monthly',
          membersCount: 1,
          quotaUsed: 0,
          quotaLimit: 0,
          passDaysLeft: 0,
          passHoursLeft: 0,
          accentTone: 'neutral',
        };
        state.organizations.push(org);
        state.securityPolicies.push({
          tenantId: org.id,
          zeroTrustEnforced: true,
          mfaRequired: false,
          wafMode: 'blocking',
          updatedAt: nowIso,
        });

        user = {
          id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tenantId: org.id,
          name: verified.name,
          email: verified.email,
          initials: deriveOrgInitials(verified.name),
          role: 'Owner',
          passwordHash: null,
          isActive: true,
          googleConnected: true,
          googleEmail: verified.email,
          lastLoginAt: nowIso,
          createdAt: nowIso,
        };
        state.users.push(user);

        recordAuditLog(state, {
          tenantId: org.id,
          actorId: user.id,
          action: 'USER_REGISTERED_GMAIL',
          target: verified.email,
        });
      } else {
        user.googleConnected = true;
        user.googleEmail = verified.email;
        user.lastLoginAt = nowIso;
      }

      const currentStatus = org.subscriptionStatus ?? 'pending';
      const hasLiveTrial =
        currentStatus === 'trialing' &&
        (!org.trialEndsAt || Date.parse(org.trialEndsAt) > nowMs);
      const hasActiveAccess = currentStatus === 'active' || hasLiveTrial;

      const gmailAlreadyUsedElsewhere = state.organizations.some(
        (other) =>
          other.id !== org!.id &&
          other.gmailTrialEmail &&
          other.gmailTrialEmail.toLowerCase() === verified.email
      );

      let trialActivatedNow = false;
      let trialAlreadyUsed = false;

      if (!hasActiveAccess) {
        if (org.gmailTrialUsedAt || gmailAlreadyUsedElsewhere) {
          trialAlreadyUsed = true;
        } else {
          const endsAt = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
          org.planCode = 'PASS';
          org.plan = planCodeToOrgPlanLabel('PASS');
          org.subscriptionStatus = 'trialing';
          org.subscriptionCycle = 'monthly';
          org.trialType = 'gmail_24h';
          org.trialUsedAt = org.trialUsedAt ?? nowIso;
          org.gmailTrialUsedAt = nowIso;
          org.gmailTrialEmail = verified.email;
          org.trialEndsAt = endsAt;
          org.passDaysLeft = 0;
          org.passHoursLeft = 24;
          org.quotaLimit = Math.max(org.quotaLimit, PLAN_BY_CODE.PASS.quotaLimit);
          trialActivatedNow = true;

          recordAuditLog(state, {
            tenantId: org.id,
            actorId: user.id,
            action: 'GMAIL_TRIAL_24H_ACTIVATED',
            target: `${verified.email}:until_${endsAt}`,
          });
        }
      }

      return {
        user,
        organization: org,
        trialActivatedNow,
        trialAlreadyUsed,
      };
    });

    const accessToken = issueAccessToken(outcome.user);
    const { refreshToken } = await issueRefreshToken(outcome.user.id, outcome.organization.id);
    const csrfToken = issueCsrfToken(outcome.user.id);

    res.json({
      accessToken,
      refreshToken,
      csrfToken,
      user: toPublicMember(outcome.user),
      organization: outcome.organization,
      googleConnected: true,
      googleEmail: verified.email,
      trialActivatedNow: outcome.trialActivatedNow,
      trialAlreadyUsed: outcome.trialAlreadyUsed,
      trialDurationHours: 24,
    });
  })
);


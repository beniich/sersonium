import type { NextFunction, Request, Response } from 'express';
import { getUemAgentApiKey, isProductionEnv } from '../config/security';
import {
  type AccessTokenPayload,
  type MemberRole,
  verifyAccessToken,
  verifyCsrfToken,
} from '../services/jwt';
import { verifyAccessToken as verifyV1AccessToken } from '../../config/jwt.js';
import { verifyCsrfToken as verifyV1CsrfToken } from '../../middlewares/csrf.middleware.js';
import { loadStore, withStoreTransaction } from '../store';

export interface AuthenticatedRequest extends Request {
  auth?: AccessTokenPayload;
}

const REQUEST_TIMESTAMP_WINDOW_MS = 5 * 60 * 1000;

function mapV1RoleToOrbitRole(role?: string): MemberRole {
  switch ((role || '').toLowerCase()) {
    case 'admin':
      return 'Owner';
    case 'operator':
      return 'Operator';
    case 'technician':
      return 'Member';
    case 'auditor':
    case 'viewer':
      return 'Viewer';
    default:
      return 'Member';
  }
}

export async function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const headerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
  const cookieToken =
    typeof req.cookies?.sensorium_access_token === 'string'
      ? req.cookies.sensorium_access_token
      : undefined;
  const token = headerToken || cookieToken;

  if (!token) {
    res.status(401).json({ error: 'Authentication required (missing Bearer token).' });
    return;
  }

  const decoded = verifyAccessToken(token);
  if (decoded) {
    try {
      const store = await loadStore();
      const user = store.users.find((u) => u.id === decoded.sub);
      if (!user || !user.isActive) {
        res.status(401).json({ error: 'User account not found or deactivated.' });
        return;
      }
      req.auth = {
        ...decoded,
        tenantId: user.tenantId,
        role: user.role,
      };
      next();
      return;
    } catch {
      res.status(503).json({ error: 'Authentication service temporarily unavailable.' });
      return;
    }
  }

  // Fallback: verify Sersonium /api/v1 Prisma JWT
  try {
    const v1Decoded = verifyV1AccessToken(token);
    const tenantId = v1Decoded.tenantId || `org-${v1Decoded.userId}`;
    const mappedRole = mapV1RoleToOrbitRole(v1Decoded.role);
    const displayName = v1Decoded.name || v1Decoded.email?.split('@')[0] || 'Sensorium User';

    const store = await loadStore();
    const hasOrg = store.organizations.some((o) => o.id === tenantId);
    const hasUser = store.users.some((u) => u.id === v1Decoded.userId);

    if (!hasOrg || !hasUser) {
      await withStoreTransaction((tx) => {
        if (!tx.organizations.some((o) => o.id === tenantId)) {
          const tier = String(v1Decoded.subscriptionTier || 'pro').toUpperCase();
          const planCode =
            tier === 'ENTERPRISE' ? 'ENTERPRISE' : tier === 'PRO' ? 'PRO' : tier === 'SILVER' || tier === 'STARTER' || tier === 'PASS' ? 'PASS' : 'FREE';
          tx.organizations.push({
            id: tenantId,
            name: v1Decoded.organizationName || 'SENSORIUM Workspace',
            initials: (v1Decoded.organizationName || 'SW').slice(0, 2).toUpperCase(),
            plan: planCode === 'ENTERPRISE' ? 'Enterprise' : planCode === 'PRO' ? 'Pro' : planCode === 'PASS' ? 'Pass' : 'Free',
            planCode,
            subscriptionStatus: 'active',
            subscriptionCycle: 'monthly',
            quotaUsed: 0,
            quotaLimit: planCode === 'ENTERPRISE' ? 100000 : planCode === 'PRO' ? 10000 : 1000,
            maxUsers: planCode === 'ENTERPRISE' ? 500 : 25,
            membersCount: 1,
            trialUsed: true,
            trialEndsAt: null,
            subscriptionExpiresAt: null,
            createdAt: new Date().toISOString(),
          });
        }
        if (!tx.users.some((u) => u.id === v1Decoded.userId)) {
          tx.users.push({
            id: v1Decoded.userId,
            tenantId,
            name: displayName,
            email: v1Decoded.email,
            role: mappedRole,
            avatarAccent: 'orange',
            isActive: true,
            hasPassword: true,
            passwordHash: '',
            createdAt: new Date().toISOString(),
          });
        }
      });
    }

    req.auth = {
      sub: v1Decoded.userId,
      email: v1Decoded.email,
      name: displayName,
      tenantId,
      role: mappedRole,
      type: 'access',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 900,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired access token.' });
  }
}

export function requireTenant(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.auth?.tenantId) {
    res.status(403).json({ error: 'Organization (tenant) context required.' });
    return;
  }
  const requestedTenant =
    typeof req.headers['x-tenant-id'] === 'string' ? req.headers['x-tenant-id'].trim() : '';
  if (requestedTenant && requestedTenant !== req.auth.tenantId) {
    res.status(403).json({ error: 'Cross-organization access denied.' });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: MemberRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const role = req.auth?.role;
    if (!role) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };
}

export function csrfProtection(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const csrfToken =
    typeof req.headers['x-csrf-token'] === 'string' ? req.headers['x-csrf-token'].trim() : '';
  const sessionSeed = req.auth?.sub;

  const isOrbitCsrfValid = Boolean(sessionSeed && verifyCsrfToken(csrfToken, sessionSeed));
  const isV1CsrfValid = Boolean(csrfToken && verifyV1CsrfToken(csrfToken));

  if (!isOrbitCsrfValid && !isV1CsrfValid) {
    res.status(403).json({ error: 'Invalid or missing CSRF token.' });
    return;
  }

  const rawTimestamp = req.headers['x-request-timestamp'];
  if (typeof rawTimestamp === 'string' && rawTimestamp.trim().length > 0) {
    const ts = Number(rawTimestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > REQUEST_TIMESTAMP_WINDOW_MS) {
      res.status(403).json({ error: 'Request timestamp expired (check your system clock).' });
      return;
    }
  }

  next();
}

export function requireUemApiKey(req: Request, res: Response, next: NextFunction): void {
  const expectedKey = getUemAgentApiKey();
  if (!expectedKey) {
    if (isProductionEnv()) {
      res.status(503).json({ error: 'UEM_AGENT_API_KEY not configured in production.' });
      return;
    }
    res.status(401).json({ error: 'UEM API key required.' });
    return;
  }

  const provided =
    typeof req.headers['x-uem-api-key'] === 'string'
      ? req.headers['x-uem-api-key'].trim()
      : '';
  if (provided !== expectedKey) {
    res.status(401).json({ error: 'Invalid UEM API key.' });
    return;
  }
  next();
}

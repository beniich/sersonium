import type { NextFunction, Request, Response } from 'express';
import { getUemAgentApiKey, isProductionEnv } from '../config/security.ts';
import {
  type AccessTokenPayload,
  type MemberRole,
  verifyAccessToken,
  verifyCsrfToken,
} from '../services/jwt.ts';
import { loadStore } from '../store.ts';

export interface AuthenticatedRequest extends Request {
  auth?: AccessTokenPayload;
}

const REQUEST_TIMESTAMP_WINDOW_MS = 5 * 60 * 1000;

export async function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;

  if (!token) {
    res.status(401).json({ error: 'Authentication required (missing Bearer token).' });
    return;
  }

  const decoded = verifyAccessToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired access token.' });
    return;
  }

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
  } catch {
    res.status(503).json({ error: 'Authentication service temporarily unavailable.' });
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

  if (!sessionSeed || !verifyCsrfToken(csrfToken, sessionSeed)) {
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

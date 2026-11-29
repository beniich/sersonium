import crypto from 'node:crypto';
import { getCsrfSecret, getJwtSecret } from '../config/security.ts';
import { kvDel, kvGet, kvSet } from './redisStore.ts';

export type MemberRole = 'Owner' | 'Admin' | 'Member' | 'Operator' | 'Viewer';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  tenantId: string;
  role: MemberRole;
  type: 'access';
  iat: number;
  exp: number;
}

export interface RefreshTokenPayload {
  sub: string;
  tenantId: string;
  jti: string;
  familyId: string;
  type: 'refresh';
  iat: number;
  exp: number;
}

const ACCESS_TTL_SEC = 15 * 60;
const REFRESH_TTL_SEC = 7 * 24 * 60 * 60;

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signJwt(payload: object, secret: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${signature}`;
}

function verifyJwt<T extends { exp?: number }>(token: string, secret: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest()
  );
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as T;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp === 'number' && parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function issueAccessToken(user: {
  id: string;
  email: string;
  name: string;
  tenantId: string;
  role: MemberRole;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    tenantId: user.tenantId,
    role: user.role,
    type: 'access',
    iat: nowSec,
    exp: nowSec + ACCESS_TTL_SEC,
  };
  return signJwt(payload, getJwtSecret());
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const decoded = verifyJwt<AccessTokenPayload>(token, getJwtSecret());
  if (!decoded || decoded.type !== 'access' || !decoded.sub || !decoded.tenantId) {
    return null;
  }
  return decoded;
}

export async function issueRefreshToken(
  userId: string,
  tenantId: string,
  existingFamilyId?: string
): Promise<{ refreshToken: string; jti: string; familyId: string }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const jti = crypto.randomUUID();
  const familyId = existingFamilyId ?? crypto.randomUUID();
  const payload: RefreshTokenPayload = {
    sub: userId,
    tenantId,
    jti,
    familyId,
    type: 'refresh',
    iat: nowSec,
    exp: nowSec + REFRESH_TTL_SEC,
  };
  await kvSet(
    `refresh:${jti}`,
    JSON.stringify({ userId, tenantId, familyId, active: true }),
    REFRESH_TTL_SEC
  );
  await kvSet(`refresh-family:${familyId}`, jti, REFRESH_TTL_SEC);
  return {
    refreshToken: signJwt(payload, getJwtSecret()),
    jti,
    familyId,
  };
}

export async function rotateRefreshToken(
  token: string
): Promise<
  | { ok: true; userId: string; tenantId: string; nextRefreshToken: string }
  | { ok: false; reason: 'invalid' | 'reused' }
> {
  const decoded = verifyJwt<RefreshTokenPayload>(token, getJwtSecret());
  if (!decoded || decoded.type !== 'refresh' || !decoded.jti || !decoded.familyId) {
    return { ok: false, reason: 'invalid' };
  }

  const activeFamilyJti = await kvGet(`refresh-family:${decoded.familyId}`);
  const storedRaw = await kvGet(`refresh:${decoded.jti}`);

  // If this token was already rotated or family revoked, revoke the whole family (reuse detection)
  if (!storedRaw || activeFamilyJti !== decoded.jti) {
    await kvDel(`refresh-family:${decoded.familyId}`);
    if (activeFamilyJti) {
      await kvDel(`refresh:${activeFamilyJti}`);
    }
    return { ok: false, reason: 'reused' };
  }

  await kvDel(`refresh:${decoded.jti}`);
  const next = await issueRefreshToken(decoded.sub, decoded.tenantId, decoded.familyId);
  return {
    ok: true,
    userId: decoded.sub,
    tenantId: decoded.tenantId,
    nextRefreshToken: next.refreshToken,
  };
}

export async function revokeRefreshToken(token: string): Promise<void> {
  const decoded = verifyJwt<RefreshTokenPayload>(token, getJwtSecret());
  if (!decoded) return;
  await kvDel(`refresh:${decoded.jti}`);
  await kvDel(`refresh-family:${decoded.familyId}`);
}

export function issueCsrfToken(sessionSeed: string): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const sig = crypto
    .createHmac('sha256', getCsrfSecret())
    .update(`${sessionSeed}:${nonce}`)
    .digest('hex');
  return `${nonce}.${sig}`;
}

export function verifyCsrfToken(token: string | undefined, sessionSeed: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [nonce, sig] = token.split('.');
  if (!nonce || !sig) return false;
  const expected = crypto
    .createHmac('sha256', getCsrfSecret())
    .update(`${sessionSeed}:${nonce}`)
    .digest('hex');
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

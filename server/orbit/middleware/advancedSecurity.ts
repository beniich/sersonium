import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self' http://localhost:* https://*.googleapis.com https://*.gstatic.com; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' http://localhost:* ws://localhost:* wss://* https://*.googleapis.com https://*.gstatic.com https://*.firebaseapp.com https://accounts.google.com https://www.paypal.com https://api-m.paypal.com https://api-m.sandbox.paypal.com; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.paypal.com; worker-src 'self' blob:;"
  );
  next();
}

const seenNonces = new Set<string>();

export function antiReplayGuard(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  const nonce = req.headers['x-request-nonce'] as string | undefined;
  if (nonce && nonce.trim().length >= 8) {
    if (seenNonces.has(nonce)) {
      res.status(403).json({ error: 'Duplicate or replayed request detected.' });
      return;
    }
    seenNonces.add(nonce);
    if (seenNonces.size > 5000) {
      const first = seenNonces.values().next().value;
      if (first) seenNonces.delete(first);
    }
  }
  next();
}

export function payloadSanitizer(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    const sanitizeValue = (val: unknown): unknown => {
      if (typeof val === 'string') {
        return val.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
      }
      if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i += 1) {
          val[i] = sanitizeValue(val[i]);
        }
        return val;
      }
      if (val && typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        for (const [k, v] of Object.entries(obj)) {
          obj[k] = sanitizeValue(v);
        }
      }
      return val;
    };
    sanitizeValue(req.body);
  }
  next();
}

export function resilienceGuard(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (duration > 3000) {
      console.warn(`[resilience] Slow request warning: ${req.method} ${req.originalUrl} took ${duration}ms`);
    }
  });
  next();
}

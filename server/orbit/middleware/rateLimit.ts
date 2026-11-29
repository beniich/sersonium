import type { NextFunction, Request, Response } from 'express';
import { kvIncrWithWindow } from '../services/redisStore.ts';

export function rateLimit(options: {
  keyPrefix: string;
  maxRequests: number;
  windowSeconds: number;
}) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ||
      req.ip ||
      'unknown';
    const key = `rl:${options.keyPrefix}:${ip}`;
    try {
      const count = await kvIncrWithWindow(key, options.windowSeconds);
      if (count > options.maxRequests) {
        res.status(429).json({
          error: 'Too many requests. Please wait a moment.',
          code: 'RATE_LIMITED',
        });
        return;
      }
    } catch {
      // Allow only if counter backend failed unexpectedly, log silently
    }
    next();
  };
}

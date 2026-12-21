import crypto from 'node:crypto';

let cachedEphemeralJwtSecret: string | null = null;
let cachedEphemeralCsrfSecret: string | null = null;

function getOrCreateEphemeralSecret(current: string | null): { value: string; next: string } {
  if (current) return { value: current, next: current };
  const generated = crypto.randomBytes(32).toString('hex');
  return { value: generated, next: generated };
}

export function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim() || process.env.CSRF_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const { value, next } = getOrCreateEphemeralSecret(cachedEphemeralJwtSecret);
  cachedEphemeralJwtSecret = next;
  return value;
}

export function getCsrfSecret(): string {
  const configured = process.env.CSRF_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const { value, next } = getOrCreateEphemeralSecret(cachedEphemeralCsrfSecret);
  cachedEphemeralCsrfSecret = next;
  return value;
}

export function getUemAgentApiKey(): string | null {
  const key = process.env.UEM_AGENT_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function getPayPalRuntimeConfig(): {
  mode: 'sandbox' | 'live';
  clientId: string | null;
  clientSecret: string | null;
  webhookId: string | null;
  webhookSecret: string | null;
  apiBaseUrl: string;
  restConfigured: boolean;
} {
  const mode = process.env.PAYPAL_MODE?.trim().toLowerCase() === 'live' ? 'live' : 'sandbox';
  const clientId = process.env.PAYPAL_CLIENT_ID?.trim() || null;
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim() || null;
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim() || null;
  const webhookSecret = process.env.PAYPAL_WEBHOOK_SECRET?.trim() || null;
  return {
    mode,
    clientId,
    clientSecret,
    webhookId,
    webhookSecret,
    apiBaseUrl:
      mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com',
    restConfigured: Boolean(clientId && clientSecret),
  };
}

export function getProductionDiagnostics(): {
  jwtConfigured: boolean;
  csrfConfigured: boolean;
  uemKeyConfigured: boolean;
  paypalConfigured: boolean;
  paypalMode: 'sandbox' | 'live';
  redisConfigured: boolean;
} {
  const jwt = process.env.JWT_SECRET?.trim() || process.env.CSRF_SECRET?.trim();
  const csrf = process.env.CSRF_SECRET?.trim();
  const pp = getPayPalRuntimeConfig();
  return {
    jwtConfigured: Boolean(jwt && jwt.length >= 16),
    csrfConfigured: Boolean(csrf && csrf.length >= 32),
    uemKeyConfigured: Boolean(getUemAgentApiKey()),
    paypalConfigured: pp.restConfigured,
    paypalMode: pp.mode,
    redisConfigured: Boolean(process.env.REDIS_URL?.trim()),
  };
}

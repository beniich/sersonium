import fs from 'node:fs/promises';
import path from 'node:path';

export interface VerifiedGoogleIdentity {
  email: string;
  name: string;
  googleSub: string;
  emailVerified: boolean;
}

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

async function loadFirebaseAppletConfig(): Promise<FirebaseAppletConfig> {
  if (cachedConfig) return cachedConfig;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = await fs.readFile(configPath, 'utf8');
    cachedConfig = JSON.parse(raw) as FirebaseAppletConfig;
    return cachedConfig;
  } catch {
    return {};
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Verifies a client-obtained Google OAuth access token or Firebase ID token
 * directly against Google Identity endpoints. Never trusts raw email claims.
 */
export async function verifyGoogleIdentity(params: {
  googleAccessToken?: string;
  firebaseIdToken?: string;
}): Promise<VerifiedGoogleIdentity> {
  const googleAccessToken =
    typeof params.googleAccessToken === 'string' ? params.googleAccessToken.trim() : '';
  const firebaseIdToken =
    typeof params.firebaseIdToken === 'string' ? params.firebaseIdToken.trim() : '';

  if (!googleAccessToken && !firebaseIdToken) {
    throw new Error('A Google authentication token is required.');
  }

  if (googleAccessToken) {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: {
        Authorization: `Bearer ${googleAccessToken}`,
      },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
      };
      const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
      if (!email || !isValidEmail(email) || data.email_verified === false) {
        throw new Error('Google account email is missing or unverified.');
      }
      return {
        email,
        name:
          (typeof data.name === 'string' && data.name.trim()) ||
          email.split('@')[0] ||
          'Google User',
        googleSub: typeof data.sub === 'string' ? data.sub : email,
        emailVerified: true,
      };
    }
    if (!firebaseIdToken) {
      throw new Error('Google access token verification failed.');
    }
  }

  if (firebaseIdToken) {
    const cfg = await loadFirebaseAppletConfig();
    const apiKey = (process.env.FIREBASE_WEB_API_KEY || cfg.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Firebase Web API key is not configured on the server.');
    }

    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: firebaseIdToken }),
      }
    );
    if (!res.ok) {
      throw new Error('Google sign-in token verification failed.');
    }
    const payload = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const userInfo = payload.users?.[0];
    const email =
      typeof userInfo?.email === 'string' ? userInfo.email.trim().toLowerCase() : '';
    if (!email || !isValidEmail(email) || userInfo?.emailVerified === false) {
      throw new Error('Google account email is missing or unverified.');
    }

    return {
      email,
      name:
        (typeof userInfo?.displayName === 'string' && userInfo.displayName.trim()) ||
        email.split('@')[0] ||
        'Google User',
      googleSub: typeof userInfo?.localId === 'string' ? userInfo.localId : email,
      emailVerified: true,
    };
  }

  throw new Error('Unable to verify Google account.');
}

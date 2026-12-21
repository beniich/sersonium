import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type PopupRedirectResolver,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  createSingleFlightRunner,
  normalizeFirebaseAuthError,
  wrapEventManagerForPopupSafety,
  type EventManagerLike,
} from './googleAuthHelpers';

export const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

interface BrowserPopupRedirectResolverInstance {
  iframes?: Record<
    string,
    {
      send: (
        type: string,
        message: Record<string, unknown>,
        callback: (result: Array<Record<string, unknown>>) => void,
        filter: unknown
      ) => void;
    }
  >;
  originValidationPromises?: Record<string, Promise<void>>;
  _initialize(auth: { _key?: () => string }): Promise<EventManagerLike>;
  _originValidation(auth: { _key?: () => string }): Promise<void>;
  _isIframeWebStorageSupported(
    auth: { _key?: () => string },
    cb: (supported: boolean) => void
  ): void;
}

function resolveSafePopupResolver(): PopupRedirectResolver {
  if (typeof browserPopupRedirectResolver !== 'function') {
    return browserPopupRedirectResolver;
  }

  const BaseResolver =
    browserPopupRedirectResolver as unknown as new () => BrowserPopupRedirectResolverInstance;

  class SafePopupRedirectResolver extends BaseResolver {
    override async _initialize(authInternal: { _key?: () => string }): Promise<EventManagerLike> {
      const manager = await super._initialize(authInternal);
      return wrapEventManagerForPopupSafety(manager);
    }

    override async _originValidation(authInternal: { _key?: () => string }): Promise<void> {
      try {
        await super._originValidation(authInternal);
      } catch (err) {
        const key = authInternal._key?.();
        if (key && this.originValidationPromises) {
          delete this.originValidationPromises[key];
        }
        throw err;
      }
    }

    override _isIframeWebStorageSupported(
      authInternal: { _key?: () => string },
      cb: (supported: boolean) => void
    ): void {
      const key = authInternal._key?.();
      const iframe = key ? this.iframes?.[key] : undefined;
      const gapiCrossOriginFilter = (
        window as unknown as {
          gapi?: { iframes?: { CROSS_ORIGIN_IFRAMES_FILTER?: unknown } };
        }
      ).gapi?.iframes?.CROSS_ORIGIN_IFRAMES_FILTER;

      if (!iframe || typeof iframe.send !== 'function' || !gapiCrossOriginFilter) {
        super._isIframeWebStorageSupported(authInternal, cb);
        return;
      }

      let settled = false;
      iframe.send(
        'webStorageSupport',
        { type: 'webStorageSupport' },
        (result) => {
          if (settled) return;
          const isSupported = result?.[0]?.webStorageSupport;
          if (isSupported !== undefined) {
            settled = true;
            cb(Boolean(isSupported));
          }
        },
        gapiCrossOriginFilter
      );
    }
  }

  return SafePopupRedirectResolver as unknown as PopupRedirectResolver;
}

const safePopupResolver = resolveSafePopupResolver();

let cachedAccessToken: string | null = null;
let isSigningIn = false;

onAuthStateChanged(auth, (user) => {
  if (!user && !isSigningIn) {
    cachedAccessToken = null;
  }
});

export interface GmailSignInResult {
  email: string;
  name: string;
  googleAccessToken?: string;
  firebaseIdToken: string;
}

const runSingleFlightGoogleSignIn = createSingleFlightRunner<GmailSignInResult>(async () => {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider, safePopupResolver);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const googleAccessToken = credential?.accessToken ?? undefined;
    const firebaseIdToken = await result.user.getIdToken();

    if (googleAccessToken) {
      cachedAccessToken = googleAccessToken;
    }

    const email = result.user.email?.trim().toLowerCase() ?? '';
    if (!email) {
      throw new Error('No email address was returned by your Google account.');
    }

    return {
      email,
      name: result.user.displayName?.trim() || email.split('@')[0] || 'Gmail User',
      googleAccessToken,
      firebaseIdToken,
    };
  } catch (err) {
    throw normalizeFirebaseAuthError(err);
  } finally {
    isSigningIn = false;
  }
});

export async function signInWithGoogleForGmailTrial(): Promise<GmailSignInResult> {
  return runSingleFlightGoogleSignIn();
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  try {
    await signOut(auth);
  } catch {
    // ignore sign-out errors if no active firebase user
  }
}

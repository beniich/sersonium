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
  hasActiveUserGesture,
  isEmbeddedFrame,
  normalizeFirebaseAuthError,
  shouldFallbackToGis,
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
      const fallbackTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cb(false);
      }, 1500);

      iframe.send(
        'webStorageSupport',
        { type: 'webStorageSupport' },
        (result) => {
          if (settled) return;
          const isSupported = result?.[0]?.webStorageSupport;
          if (isSupported !== undefined) {
            settled = true;
            window.clearTimeout(fallbackTimer);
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
  firebaseIdToken?: string;
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsNamespace {
  oauth2?: {
    initTokenClient: (config: {
      client_id: string;
      scope: string;
      callback: (response: GisTokenResponse) => void;
      error_callback?: (err: { type?: string; message?: string }) => void;
    }) => GisTokenClient;
  };
}

let gisScriptPromise: Promise<void> | null = null;
let preferGisSignIn = false;

function getInitTokenClient(): NonNullable<GoogleAccountsNamespace['oauth2']>['initTokenClient'] | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { google?: { accounts?: GoogleAccountsNamespace } };
  const fn = win.google?.accounts?.oauth2?.initTokenClient;
  return typeof fn === 'function' ? fn : null;
}

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a browser environment.'));
  }
  if (getInitTokenClient()) {
    return Promise.resolve();
  }
  if (!gisScriptPromise) {
    gisScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src^="https://accounts.google.com/gsi/client"]'
      );
      if (existing) {
        if (getInitTokenClient()) {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            gisScriptPromise = null;
            reject(new Error('Unable to load Google Identity Services script.'));
          },
          { once: true }
        );
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisScriptPromise = null;
        reject(new Error('Unable to load Google Identity Services script.'));
      };
      document.head.appendChild(script);
    });
  }
  return gisScriptPromise;
}

if (typeof window !== 'undefined') {
  void loadGisScript().catch(() => {
    // will retry on interaction if offline during boot
  });
}

function requestGisAccessTokenSync(clientId: string): Promise<string> {
  const initTokenClient = getInitTokenClient();
  if (!initTokenClient) {
    return Promise.reject(new Error('Google Identity Services OAuth client is not ready yet.'));
  }

  return new Promise<string>((resolve, reject) => {
    const client = initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      callback: (response) => {
        if (response.error) {
          reject(response);
          return;
        }
        if (!response.access_token) {
          reject(new Error('Google sign-in did not return an access token.'));
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        reject(err);
      },
    });
    // Must execute synchronously within the click handler to retain browser popup permission.
    client.requestAccessToken({ prompt: 'select_account' });
  });
}

async function completeGisSignIn(accessTokenPromise: Promise<string>): Promise<GmailSignInResult> {
  const accessToken = await accessTokenPromise;

  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!userInfoRes.ok) {
    throw new Error('Unable to fetch your verified Google profile.');
  }
  const userInfo = (await userInfoRes.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  const email = typeof userInfo.email === 'string' ? userInfo.email.trim().toLowerCase() : '';
  if (!email || userInfo.email_verified === false) {
    throw new Error('No verified email address was returned by your Google account.');
  }

  cachedAccessToken = accessToken;
  return {
    email,
    name: userInfo.name?.trim() || email.split('@')[0] || 'Gmail User',
    googleAccessToken: accessToken,
  };
}

function handleGisFailure(gisErr: unknown): Error {
  const gisNormalized = normalizeFirebaseAuthError(gisErr);
  const gisType = typeof (gisErr as { type?: unknown })?.type === 'string'
    ? (gisErr as { type: string }).type
    : '';
  const oauthError = typeof (gisErr as { error?: unknown })?.error === 'string'
    ? (gisErr as { error: string }).error
    : '';
  if (
    gisType === 'popup_closed' ||
    gisType === 'popup_failed_to_open' ||
    oauthError === 'access_denied'
  ) {
    return gisNormalized;
  }
  return new Error(
    'Google Sign-In is unavailable in this embedded preview or origin. Open the app in a standard browser tab or create your account with email & 10-Day Discovery Pass.'
  );
}

const runSingleFlightGoogleSignIn = createSingleFlightRunner<GmailSignInResult>(() => {
  const oAuthClientId =
    typeof (firebaseConfig as { oAuthClientId?: unknown }).oAuthClientId === 'string'
      ? (firebaseConfig as { oAuthClientId: string }).oAuthClientId.trim()
      : '';

  // Inside cross-origin iframes (like AI Studio preview) or after a prior Firebase storage/domain fallback,
  // launch GIS synchronously inside the click gesture instead of wasting user activation on Firebase's iframe check.
  if (oAuthClientId && (preferGisSignIn || isEmbeddedFrame()) && getInitTokenClient()) {
    isSigningIn = true;
    return completeGisSignIn(requestGisAccessTokenSync(oAuthClientId))
      .catch((gisErr) => {
        throw handleGisFailure(gisErr);
      })
      .finally(() => {
        isSigningIn = false;
      });
  }

  return (async () => {
    if (oAuthClientId && (preferGisSignIn || isEmbeddedFrame())) {
      await loadGisScript();
      preferGisSignIn = true;
      if (!hasActiveUserGesture() || !getInitTokenClient()) {
        throw new Error(
          'Google Sign-In finished initializing. Please click the button once more to open the Google popup.'
        );
      }
      isSigningIn = true;
      try {
        return await completeGisSignIn(requestGisAccessTokenSync(oAuthClientId));
      } catch (gisErr) {
        throw handleGisFailure(gisErr);
      } finally {
        isSigningIn = false;
      }
    }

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
      if (shouldFallbackToGis(err) && oAuthClientId) {
        preferGisSignIn = true;
        if (getInitTokenClient() && hasActiveUserGesture()) {
          try {
            return await completeGisSignIn(requestGisAccessTokenSync(oAuthClientId));
          } catch (gisErr) {
            throw handleGisFailure(gisErr);
          }
        }
        void loadGisScript().catch(() => {});
        throw new Error(
          'Direct Google Sign-In is ready for this browser environment. Please click the Google button once more to open the popup (or use email + 10-Day Discovery Pass).'
        );
      }
      throw normalizeFirebaseAuthError(err);
    } finally {
      isSigningIn = false;
    }
  })();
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

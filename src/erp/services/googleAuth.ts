import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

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

export async function signInWithGoogleForGmailTrial(): Promise<GmailSignInResult> {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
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
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before completing.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Browser blocked the Google sign-in popup. Please allow popups and try again.');
    }
    throw err instanceof Error ? err : new Error('Google sign-in failed.');
  } finally {
    isSigningIn = false;
  }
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

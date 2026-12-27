export type AuthHeaderModalTarget = 'signin' | 'signup';

export interface AuthHeaderVisibility {
  isOnline: boolean;
  showSignIn: boolean;
  showSignUp: boolean;
  showProfile: boolean;
  primaryAuthLabel: 'Sign in' | 'Sign up';
  primaryAuthModal: AuthHeaderModalTarget;
}

/**
 * Resolves which authentication action button is displayed in the header bar:
 * - Signed out ("hors ligne"): show "Sign in" (hide "Sign up" and profile).
 * - Signed in ("en ligne"): show "Sign up" alongside the user's profile button (hide "Sign in").
 */
export function resolveAuthHeaderVisibility(params: {
  isAuthenticated: boolean;
}): AuthHeaderVisibility {
  const isOnline = Boolean(params.isAuthenticated);
  return {
    isOnline,
    showSignIn: !isOnline,
    showSignUp: isOnline,
    showProfile: isOnline,
    primaryAuthLabel: isOnline ? 'Sign up' : 'Sign in',
    primaryAuthModal: isOnline ? 'signup' : 'signin',
  };
}

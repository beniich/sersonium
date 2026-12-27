import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAuthHeaderVisibility } from './authHeaderState';

test('resolveAuthHeaderVisibility shows Sign in and hides Sign up when signed out (offline)', () => {
  const result = resolveAuthHeaderVisibility({ isAuthenticated: false });
  assert.deepEqual(result, {
    isOnline: false,
    showSignIn: true,
    showSignUp: false,
    showProfile: false,
    primaryAuthLabel: 'Sign in',
    primaryAuthModal: 'signin',
  });
});

test('resolveAuthHeaderVisibility shows Sign up and profile and hides Sign in when signed in (online)', () => {
  const result = resolveAuthHeaderVisibility({ isAuthenticated: true });
  assert.deepEqual(result, {
    isOnline: true,
    showSignIn: false,
    showSignUp: true,
    showProfile: true,
    primaryAuthLabel: 'Sign up',
    primaryAuthModal: 'signup',
  });
});

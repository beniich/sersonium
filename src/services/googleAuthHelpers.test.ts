import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSingleFlightRunner,
  guardPopupOperationConsumer,
  normalizeFirebaseAuthError,
  shouldFallbackToGis,
  wrapEventManagerForPopupSafety,
  type PopupConsumerLike,
} from './googleAuthHelpers';

test('normalizeFirebaseAuthError maps Firebase, GIS, and internal assertion errors to user-friendly messages', () => {
  assert.equal(
    normalizeFirebaseAuthError({ code: 'auth/popup-closed-by-user' }).message,
    'Google sign-in popup was closed before completing.'
  );
  assert.equal(
    normalizeFirebaseAuthError({ type: 'popup_closed' }).message,
    'Google sign-in popup was closed before completing.'
  );
  assert.equal(
    normalizeFirebaseAuthError({ error: 'access_denied' }).message,
    'Google sign-in popup was closed before completing.'
  );
  assert.equal(
    normalizeFirebaseAuthError({ code: 'auth/popup-blocked' }).message,
    'Browser blocked the Google sign-in popup. Please allow popups and try again.'
  );
  assert.equal(
    normalizeFirebaseAuthError({ type: 'popup_failed_to_open' }).message,
    'Browser blocked the Google sign-in popup. Please allow popups and try again.'
  );
  assert.equal(
    normalizeFirebaseAuthError({ code: 'auth/cancelled-popup-request' }).message,
    'Previous Google sign-in request was cancelled. Please try again.'
  );
  assert.equal(
    normalizeFirebaseAuthError({ code: 'auth/unauthorized-domain' }).message,
    'This domain is not authorized for Google Sign-In. Please open the hosted app URL or contact your administrator.'
  );
  assert.equal(
    normalizeFirebaseAuthError(new Error('INTERNAL ASSERTION FAILED: Pending promise was never set')).message,
    'Google sign-in session was interrupted. Please try clicking again.'
  );
});

test('shouldFallbackToGis triggers only on environment, storage, domain, or internal popup errors', () => {
  assert.equal(shouldFallbackToGis({ code: 'auth/web-storage-unsupported' }), true);
  assert.equal(shouldFallbackToGis({ code: 'auth/unauthorized-domain' }), true);
  assert.equal(shouldFallbackToGis({ code: 'auth/operation-not-supported-in-this-environment' }), true);
  assert.equal(shouldFallbackToGis({ code: 'auth/internal-error' }), true);
  assert.equal(
    shouldFallbackToGis(new Error('INTERNAL ASSERTION FAILED: Pending promise was never set')),
    true
  );
  assert.equal(
    shouldFallbackToGis(new Error('Unable to verify that the app domain is authorized')),
    true
  );
  assert.equal(shouldFallbackToGis({ code: 'auth/popup-closed-by-user' }), false);
  assert.equal(shouldFallbackToGis({ code: 'auth/cancelled-popup-request' }), false);
  assert.equal(shouldFallbackToGis({ code: 'auth/popup-blocked' }), false);
});

test('createSingleFlightRunner executes synchronously, coalesces concurrent calls, and resets after completion or failure', async () => {
  let invocations = 0;
  let shouldFail = false;
  let syncStarted = false;

  const run = createSingleFlightRunner(async () => {
    syncStarted = true;
    invocations += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (shouldFail) {
      throw new Error('boom');
    }
    return `ok-${invocations}`;
  });

  const p1 = run();
  assert.equal(syncStarted, true);
  const p2 = run();
  const [first, second] = await Promise.all([p1, p2]);
  assert.equal(invocations, 1);
  assert.equal(first, 'ok-1');
  assert.equal(second, 'ok-1');

  shouldFail = true;
  await assert.rejects(() => run(), /boom/);
  assert.equal(invocations, 2);

  shouldFail = false;
  const third = await run();
  assert.equal(invocations, 3);
  assert.equal(third, 'ok-3');

  const syncThrowRun = createSingleFlightRunner<string>(() => {
    throw new Error('sync-boom');
  });
  await assert.rejects(() => syncThrowRun(), /sync-boom/);
});

test('guardPopupOperationConsumer prevents Pending promise was never set crash when settled mid-flight', async () => {
  let rejectedWith: unknown = null;
  let assertionThrown = false;

  const consumer: PopupConsumerLike & {
    simulateMidFlightTimeout: () => void;
  } = {
    pendingPromise: {
      resolve: () => {},
      reject: (reason) => {
        rejectedWith = reason;
      },
    },
    resolve() {
      if (!this.pendingPromise) {
        assertionThrown = true;
        throw new Error('INTERNAL ASSERTION FAILED: Pending promise was never set');
      }
      this.pendingPromise.resolve('cred');
      this.pendingPromise = null;
    },
    reject(err) {
      if (!this.pendingPromise) {
        assertionThrown = true;
        throw new Error('INTERNAL ASSERTION FAILED: Pending promise was never set');
      }
      this.pendingPromise.reject(err);
      this.pendingPromise = null;
    },
    onError(err) {
      this.reject?.(err);
    },
    async onAuthEvent() {
      await new Promise((resolve) => setTimeout(resolve, 15));
      try {
        this.resolve?.('cred');
      } catch (err) {
        this.reject?.(err);
      }
    },
    simulateMidFlightTimeout() {
      this.reject?.(new Error('auth/popup-closed-by-user'));
    },
  };

  const manager = wrapEventManagerForPopupSafety({
    registerConsumer(target) {
      assert.equal(target, consumer);
    },
  });
  manager.registerConsumer(consumer);
  // Idempotent if called again
  guardPopupOperationConsumer(consumer);

  const inFlightEvent = Promise.resolve(consumer.onAuthEvent?.({ type: 'signInViaPopup' }));
  consumer.simulateMidFlightTimeout();
  await inFlightEvent;

  assert.equal(assertionThrown, false);
  assert.ok(rejectedWith instanceof Error);
  assert.equal((rejectedWith as Error).message, 'auth/popup-closed-by-user');
});

test('guardPopupOperationConsumer still forwards rejection when pendingPromise is active', async () => {
  let rejectedWith: unknown = null;

  const consumer: PopupConsumerLike = {
    pendingPromise: {
      resolve: () => {},
      reject: (reason) => {
        rejectedWith = reason;
      },
    },
    resolve() {
      this.pendingPromise = null;
    },
    reject(err) {
      this.pendingPromise?.reject(err);
      this.pendingPromise = null;
    },
    async onAuthEvent() {
      throw new Error('auth/network-request-failed');
    },
  };

  guardPopupOperationConsumer(consumer);
  await consumer.onAuthEvent?.({});

  assert.ok(rejectedWith instanceof Error);
  assert.equal((rejectedWith as Error).message, 'auth/network-request-failed');
});

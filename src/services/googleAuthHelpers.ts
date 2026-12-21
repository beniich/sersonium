export interface PopupConsumerLike {
  pendingPromise?: {
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
  } | null;
  resolve?: (value: unknown) => void;
  reject?: (reason?: unknown) => void;
  onError?: (error: unknown) => unknown;
  onAuthEvent?: (event: unknown) => Promise<unknown> | unknown;
}

export interface EventManagerLike {
  registerConsumer: (consumer: PopupConsumerLike) => void;
  unregisterConsumer?: (consumer: PopupConsumerLike) => void;
}

const guardedConsumers = new WeakSet<object>();
const wrappedManagers = new WeakSet<object>();

export function isPendingPromiseAssertionError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof (err as { message?: unknown })?.message === 'string'
          ? String((err as { message: string }).message)
          : '';
  return (
    message.includes('Pending promise was never set') ||
    message.includes('INTERNAL ASSERTION FAILED')
  );
}

export function normalizeFirebaseAuthError(err: unknown): Error {
  const code = typeof (err as { code?: unknown })?.code === 'string'
    ? (err as { code: string }).code
    : '';

  if (code === 'auth/popup-closed-by-user') {
    return new Error('Google sign-in popup was closed before completing.');
  }
  if (code === 'auth/cancelled-popup-request') {
    return new Error('Previous Google sign-in request was cancelled. Please try again.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Browser blocked the Google sign-in popup. Please allow popups and try again.');
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      'This domain is not authorized for Google Sign-In. Please open the hosted app URL or contact your administrator.'
    );
  }
  if (code === 'auth/web-storage-unsupported') {
    return new Error(
      'Browser storage is blocked in this context. Please enable site data/cookies or open the app in a standard browser tab.'
    );
  }
  if (code === 'auth/network-request-failed') {
    return new Error(
      'Network error while contacting Google Sign-In. Please check your connection and try again.'
    );
  }
  if (isPendingPromiseAssertionError(err)) {
    return new Error('Google sign-in session was interrupted. Please try clicking again.');
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err;
  }
  return new Error('Google sign-in failed.');
}

export function createSingleFlightRunner<T>(fn: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;

  return () => {
    if (inFlight) {
      return inFlight;
    }
    const current = Promise.resolve()
      .then(fn)
      .finally(() => {
        if (inFlight === current) {
          inFlight = null;
        }
      });
    inFlight = current;
    return current;
  };
}

/**
 * Guards a Firebase Auth PopupOperation consumer against post-settlement
 * `resolve()` / `reject()` calls from `onAuthEvent()` when `pendingPromise`
 * has already been cleared (which triggers `INTERNAL ASSERTION FAILED: Pending promise was never set`
 * in `@firebase/auth` 13.x).
 */
export function guardPopupOperationConsumer<T extends PopupConsumerLike>(consumer: T): T {
  if (!consumer || typeof consumer !== 'object' || guardedConsumers.has(consumer)) {
    return consumer;
  }
  guardedConsumers.add(consumer);

  const origResolve = consumer.resolve;
  if (typeof origResolve === 'function') {
    consumer.resolve = function safeResolve(this: T, value: unknown) {
      if (!this.pendingPromise) {
        return;
      }
      return origResolve.call(this, value);
    };
  }

  const origReject = consumer.reject;
  if (typeof origReject === 'function') {
    consumer.reject = function safeReject(this: T, reason?: unknown) {
      if (!this.pendingPromise) {
        return;
      }
      return origReject.call(this, reason);
    };
  }

  const origOnError = consumer.onError;
  if (typeof origOnError === 'function') {
    consumer.onError = function safeOnError(this: T, error: unknown) {
      if (!this.pendingPromise) {
        return;
      }
      return origOnError.call(this, error);
    };
  }

  const origOnAuthEvent = consumer.onAuthEvent;
  if (typeof origOnAuthEvent === 'function') {
    consumer.onAuthEvent = async function safeOnAuthEvent(this: T, event: unknown) {
      if (!this.pendingPromise) {
        return;
      }
      try {
        return await origOnAuthEvent.call(this, event);
      } catch (err) {
        if (!this.pendingPromise || isPendingPromiseAssertionError(err)) {
          return;
        }
        if (typeof this.reject === 'function') {
          this.reject(err);
        }
      }
    };
  }

  return consumer;
}

export function wrapEventManagerForPopupSafety<T extends EventManagerLike>(manager: T): T {
  if (!manager || typeof manager !== 'object' || wrappedManagers.has(manager)) {
    return manager;
  }
  wrappedManagers.add(manager);

  const origRegister = manager.registerConsumer;
  if (typeof origRegister === 'function') {
    manager.registerConsumer = function safeRegisterConsumer(
      this: T,
      consumer: PopupConsumerLike
    ) {
      guardPopupOperationConsumer(consumer);
      return origRegister.call(this, consumer);
    };
  }

  return manager;
}

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  type AppleNativeAuth,
  completeNativeAppleSignIn,
  type ExchangeAppleIdToken,
} from '../src/adapters/supabase/native-apple-sign-in';
import type { AuthSession } from '../src/ports/auth';

const session: AuthSession = {
  user: { id: 'apple-user', email: 'hidden@privaterelay.appleid.com' },
  accessToken: 'access-token',
};

function createAppleAuth(
  impl: Partial<AppleNativeAuth> & Pick<AppleNativeAuth, 'signInAsync'>,
): AppleNativeAuth {
  return {
    isAvailableAsync: async () => true,
    ...impl,
  };
}

describe('completeNativeAppleSignIn', () => {
  it('exchanges Apple identity token + raw nonce for a session', async () => {
    const calls: { hashedNonce?: string; token?: string; nonce?: string } = {};
    const appleAuth = createAppleAuth({
      async signInAsync({ nonce }) {
        calls.hashedNonce = nonce;
        return { identityToken: 'apple-id-token' };
      },
    });
    const exchangeIdToken: ExchangeAppleIdToken = async ({ token, nonce }) => {
      calls.token = token;
      calls.nonce = nonce;
      return { status: 'signed-in', session };
    };

    const result = await completeNativeAppleSignIn({
      appleAuth,
      exchangeIdToken,
      createNonce: () => 'raw-nonce',
      hashNonce: async (raw) => `hashed:${raw}`,
    });

    assert.deepEqual(result, { status: 'signed-in', session });
    assert.equal(calls.hashedNonce, 'hashed:raw-nonce');
    assert.equal(calls.token, 'apple-id-token');
    assert.equal(calls.nonce, 'raw-nonce');
  });

  it('returns cancelled when Apple reports request canceled', async () => {
    const appleAuth = createAppleAuth({
      async signInAsync() {
        const error = new Error('The user canceled the authorization attempt');
        (error as Error & { code: string }).code = 'ERR_REQUEST_CANCELED';
        throw error;
      },
    });

    const result = await completeNativeAppleSignIn({
      appleAuth,
      exchangeIdToken: async () => {
        throw new Error('exchange should not run');
      },
      createNonce: () => 'raw-nonce',
      hashNonce: async (raw) => raw,
    });

    assert.deepEqual(result, { status: 'cancelled' });
  });

  it('returns error when Apple omits the identity token', async () => {
    const appleAuth = createAppleAuth({
      async signInAsync() {
        return { identityToken: null };
      },
    });

    const result = await completeNativeAppleSignIn({
      appleAuth,
      exchangeIdToken: async () => {
        throw new Error('exchange should not run');
      },
      createNonce: () => 'raw-nonce',
      hashNonce: async (raw) => raw,
    });

    assert.equal(result.status, 'error');
    if (result.status !== 'error') return;
    assert.match(result.message, /identity token/i);
  });

  it('returns unavailable when native Apple auth is not available', async () => {
    const appleAuth = createAppleAuth({
      async isAvailableAsync() {
        return false;
      },
      async signInAsync() {
        throw new Error('should not run');
      },
    });

    const result = await completeNativeAppleSignIn({
      appleAuth,
      exchangeIdToken: async () => {
        throw new Error('exchange should not run');
      },
      createNonce: () => 'raw-nonce',
      hashNonce: async (raw) => raw,
    });

    assert.deepEqual(result, { status: 'unavailable' });
  });

  it('surfaces exchange errors without throwing', async () => {
    const appleAuth = createAppleAuth({
      async signInAsync() {
        return { identityToken: 'apple-id-token' };
      },
    });

    const result = await completeNativeAppleSignIn({
      appleAuth,
      exchangeIdToken: async () => ({ status: 'error', message: 'Invalid JWT' }),
      createNonce: () => 'raw-nonce',
      hashNonce: async (raw) => raw,
    });

    assert.deepEqual(result, { status: 'error', message: 'Invalid JWT' });
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createSupabaseAuthAdapter,
  type AuthLinking,
  type AuthPlatform,
  type AuthWebBrowser,
  type SupabaseAuthAdapterOptions,
} from '../src/adapters/supabase/auth';
import type { AuthPort } from '../src/ports/auth';

type AuthError = { name?: string; message: string } | null;

type FakeSession = {
  access_token: string;
  refresh_token?: string;
  user: { id: string; email?: string | null };
};

type BrowserResult = { type: string; url?: string };

type FakeAuthClient = {
  auth: {
    getSession: () => Promise<{ data: { session: FakeSession | null }; error: AuthError }>;
    signInWithPassword: (creds: {
      email: string;
      password: string;
    }) => Promise<{ data: { session: FakeSession | null }; error: AuthError }>;
    signUp: (args: unknown) => Promise<{ data: { session: FakeSession | null }; error: AuthError }>;
    signInWithOAuth: (args: {
      provider: string;
      options?: { redirectTo?: string; skipBrowserRedirect?: boolean };
    }) => Promise<{ data: { url: string | null }; error: AuthError }>;
    exchangeCodeForSession: (
      code: string,
    ) => Promise<{ data: { session: FakeSession | null }; error: AuthError }>;
    setSession: (tokens: {
      access_token: string;
      refresh_token: string;
    }) => Promise<{ data: { session: FakeSession | null }; error: AuthError }>;
    updateUser: (attrs: { password: string }) => Promise<{ error: AuthError }>;
    getUser: () => Promise<{
      data: { user: { email?: string | null } | null };
      error: AuthError;
    }>;
    resetPasswordForEmail: (
      email: string,
      opts?: { redirectTo?: string },
    ) => Promise<{ error: AuthError }>;
    signOut: () => Promise<{ error: AuthError }>;
    onAuthStateChange: (
      listener: (event: string, session: FakeSession | null) => void,
    ) => { data: { subscription: { unsubscribe: () => void } } };
  };
  /** Test spies / control knobs */
  exchangedCodes: string[];
  setSessions: Array<{ access_token: string; refresh_token: string }>;
  oauthCalls: Array<{ provider: string; redirectTo?: string }>;
  passwordSignInError: AuthError;
  exchangeError: AuthError;
  setSessionError: AuthError;
  oauthUrl: string | null;
  oauthError: AuthError;
  exchangeSession: FakeSession | null;
  setSessionResult: FakeSession | null;
};

function session(overrides: Partial<FakeSession> = {}): FakeSession {
  return {
    access_token: 'access-tok',
    refresh_token: 'refresh-tok',
    user: { id: 'user-1', email: 'user@example.com' },
    ...overrides,
  };
}

function createFakeClient(): FakeAuthClient {
  const listeners = new Set<(event: string, session: FakeSession | null) => void>();
  const fake: FakeAuthClient = {
    exchangedCodes: [],
    setSessions: [],
    oauthCalls: [],
    passwordSignInError: null,
    exchangeError: null,
    setSessionError: null,
    oauthUrl: 'https://accounts.example/oauth',
    oauthError: null,
    exchangeSession: session({ access_token: 'pkce-access' }),
    setSessionResult: session({ access_token: 'implicit-access' }),
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      async signInWithPassword() {
        if (fake.passwordSignInError) {
          return { data: { session: null }, error: fake.passwordSignInError };
        }
        return { data: { session: session() }, error: null };
      },
      async signUp() {
        return { data: { session: session() }, error: null };
      },
      async signInWithOAuth(args) {
        fake.oauthCalls.push({
          provider: args.provider,
          redirectTo: args.options?.redirectTo,
        });
        if (fake.oauthError) return { data: { url: null }, error: fake.oauthError };
        return { data: { url: fake.oauthUrl }, error: null };
      },
      async exchangeCodeForSession(code) {
        fake.exchangedCodes.push(code);
        if (fake.exchangeError) {
          return { data: { session: null }, error: fake.exchangeError };
        }
        return { data: { session: fake.exchangeSession }, error: null };
      },
      async setSession(tokens) {
        fake.setSessions.push(tokens);
        if (fake.setSessionError) {
          return { data: { session: null }, error: fake.setSessionError };
        }
        return {
          data: {
            session:
              fake.setSessionResult &&
              ({
                ...fake.setSessionResult,
                access_token: tokens.access_token,
              } satisfies FakeSession),
          },
          error: null,
        };
      },
      async updateUser() {
        return { error: null };
      },
      async getUser() {
        return { data: { user: { email: 'user@example.com' } }, error: null };
      },
      async resetPasswordForEmail() {
        return { error: null };
      },
      async signOut() {
        return { error: null };
      },
      onAuthStateChange(listener) {
        listeners.add(listener);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                listeners.delete(listener);
              },
            },
          },
        };
      },
    },
  };
  return fake;
}

function createTestDeps(
  overrides: Partial<SupabaseAuthAdapterOptions> & {
    webBrowser?: Partial<AuthWebBrowser> & {
      openAuthSessionAsync?: AuthWebBrowser['openAuthSessionAsync'];
    };
    browserResult?: BrowserResult;
  } = {},
): SupabaseAuthAdapterOptions & { browserCalls: Array<{ url: string; redirectTo: string }> } {
  const browserCalls: Array<{ url: string; redirectTo: string }> = [];
  const browserResult = overrides.browserResult ?? {
    type: 'success',
    url: 'reckoner:///?code=pkce-code',
  };

  const webBrowser: AuthWebBrowser = {
    maybeCompleteAuthSession: overrides.webBrowser?.maybeCompleteAuthSession ?? (() => {}),
    openAuthSessionAsync:
      overrides.webBrowser?.openAuthSessionAsync ??
      (async (url, redirectTo) => {
        browserCalls.push({ url, redirectTo });
        return browserResult;
      }),
  };

  return {
    platform: overrides.platform ?? { OS: 'ios' },
    linking: overrides.linking ?? {
      createURL: (path) => `reckoner://${path.replace(/^\//, '')}`,
    },
    webBrowser,
    // AuthPort suite exercises the WebBrowser path; native Apple is covered in
    // tests/native-apple-sign-in.test.ts. Mark native unavailable so Apple on
    // iOS falls through to the browser OAuth flow under test.
    appleAuth: overrides.appleAuth ?? {
      isAvailableAsync: async () => false,
      signInAsync: async () => {
        throw new Error('native Apple should not run in AuthPort browser tests');
      },
    },
    createNonce: overrides.createNonce,
    hashNonce: overrides.hashNonce,
    browserCalls,
  };
}

function createAuth(
  client: FakeAuthClient,
  deps: SupabaseAuthAdapterOptions = createTestDeps(),
): AuthPort {
  return createSupabaseAuthAdapter(client as never, deps);
}

describe('Supabase AuthPort adapter', () => {
  describe('authParams via AuthPort callbacks', () => {
    it('merges query and hash, with query winning on key collision', async () => {
      const client = createFakeClient();
      const auth = createAuth(client, createTestDeps({ platform: { OS: 'ios' } }));

      // Query access_token should win over hash; hash still supplies refresh_token + type.
      const url =
        'reckoner://callback?access_token=from-query#access_token=from-hash&refresh_token=hash-refresh&type=recovery';

      const result = await auth.consumeAuthCallback(url);

      assert.equal(result.error, null);
      assert.equal(result.recovery, true);
      assert.equal(client.setSessions.length, 1);
      assert.deepEqual(client.setSessions[0], {
        access_token: 'from-query',
        refresh_token: 'hash-refresh',
      });
      assert.equal(result.session?.accessToken, 'from-query');
    });
  });

  describe('sessionFromOAuthUrl via signInWithProvider', () => {
    it('exchanges a PKCE code for a session', async () => {
      const client = createFakeClient();
      const deps = createTestDeps({
        browserResult: { type: 'success', url: 'reckoner:///?code=auth-code-1' },
      });
      const auth = createAuth(client, deps);

      const result = await auth.signInWithProvider('google');

      assert.equal(result.status, 'signed-in');
      assert.deepEqual(client.exchangedCodes, ['auth-code-1']);
      assert.equal(client.setSessions.length, 0);
      if (result.status === 'signed-in') {
        assert.equal(result.session.accessToken, 'pkce-access');
      }
    });

    it('sets an implicit session from access_token and refresh_token', async () => {
      const client = createFakeClient();
      const deps = createTestDeps({
        browserResult: {
          type: 'success',
          url: 'reckoner:///#access_token=imp-access&refresh_token=imp-refresh',
        },
      });
      const auth = createAuth(client, deps);

      const result = await auth.signInWithProvider('google');

      assert.equal(result.status, 'signed-in');
      assert.deepEqual(client.exchangedCodes, []);
      assert.deepEqual(client.setSessions[0], {
        access_token: 'imp-access',
        refresh_token: 'imp-refresh',
      });
      if (result.status === 'signed-in') {
        assert.equal(result.session.accessToken, 'imp-access');
      }
    });

    it('short-circuits OAuth error_description and decodes + to spaces', async () => {
      const client = createFakeClient();
      const deps = createTestDeps({
        browserResult: {
          type: 'success',
          url: 'reckoner:///?error=access_denied&error_description=User+denied+access',
        },
      });
      const auth = createAuth(client, deps);

      const result = await auth.signInWithProvider('google');

      assert.deepEqual(result, {
        status: 'error',
        message: 'User denied access',
      });
      assert.equal(client.exchangedCodes.length, 0);
      assert.equal(client.setSessions.length, 0);
    });

    it('returns a generic failure when tokens are missing', async () => {
      const client = createFakeClient();
      const deps = createTestDeps({
        browserResult: { type: 'success', url: 'reckoner:///?state=only' },
      });
      const auth = createAuth(client, deps);

      const result = await auth.signInWithProvider('google');

      assert.deepEqual(result, {
        status: 'error',
        message: 'Sign-in did not complete.',
      });
    });
  });

  describe('signInWithProvider', () => {
    it('maps browser cancel to status cancelled without throwing', async () => {
      const client = createFakeClient();
      const auth = createAuth(
        client,
        createTestDeps({ browserResult: { type: 'cancel' } }),
      );

      const result = await auth.signInWithProvider('google');

      assert.deepEqual(result, { status: 'cancelled' });
    });

    it('maps browser dismiss to status cancelled without throwing', async () => {
      const client = createFakeClient();
      const auth = createAuth(
        client,
        createTestDeps({ browserResult: { type: 'dismiss' } }),
      );

      const result = await auth.signInWithProvider('apple');

      assert.deepEqual(result, { status: 'cancelled' });
    });

    it('maps non-success browser results without a URL to error', async () => {
      const client = createFakeClient();
      const auth = createAuth(
        client,
        createTestDeps({ browserResult: { type: 'locked' } }),
      );

      const result = await auth.signInWithProvider('google');

      assert.deepEqual(result, {
        status: 'error',
        message: 'Sign-in did not complete.',
      });
    });

    it('returns error when OAuth starts without a URL', async () => {
      const client = createFakeClient();
      client.oauthUrl = null;
      const auth = createAuth(client, createTestDeps());

      const result = await auth.signInWithProvider('google');

      assert.deepEqual(result, {
        status: 'error',
        message: 'Could not start sign-in.',
      });
    });

    it('guards Apple on web without attempting the OAuth flow', async () => {
      const client = createFakeClient();
      const auth = createAuth(
        client,
        createTestDeps({ platform: { OS: 'web' } }),
      );

      const result = await auth.signInWithProvider('apple');

      assert.deepEqual(result, {
        status: 'error',
        message: 'Sign in with Apple is available on iOS.',
      });
      assert.equal(client.oauthCalls.length, 0);
    });
  });

  describe('consumeAuthCallback and recovery latch', () => {
    it('returns early on web without adopting a session', async () => {
      const client = createFakeClient();
      const auth = createAuth(
        client,
        createTestDeps({ platform: { OS: 'web' } }),
      );

      const result = await auth.consumeAuthCallback(
        'reckoner:///?access_token=a&refresh_token=r&type=recovery',
      );

      assert.deepEqual(result, { session: null, recovery: false, error: null });
      assert.equal(client.setSessions.length, 0);
      assert.equal(auth.consumePasswordRecovery(), false);
    });

    it('detects type=recovery on the error path', async () => {
      const client = createFakeClient();
      const auth = createAuth(client, createTestDeps({ platform: { OS: 'ios' } }));

      const result = await auth.consumeAuthCallback(
        'reckoner:///?error=access_denied&error_description=Link+expired&type=recovery',
      );

      assert.equal(result.session, null);
      assert.equal(result.recovery, true);
      assert.equal(result.error, 'Link expired');
      assert.equal(auth.consumePasswordRecovery(), false);
    });

    it('sets the recovery latch only on a successful recovery session', async () => {
      const client = createFakeClient();
      const auth = createAuth(client, createTestDeps({ platform: { OS: 'ios' } }));

      const failed = await auth.consumeAuthCallback(
        'reckoner:///?access_token=a&refresh_token=r&type=magiclink',
      );
      assert.equal(failed.recovery, false);
      assert.equal(auth.consumePasswordRecovery(), false);

      const recovered = await auth.consumeAuthCallback(
        'reckoner:///?access_token=rec-a&refresh_token=rec-r&type=recovery',
      );
      assert.equal(recovered.recovery, true);
      assert.ok(recovered.session);
      assert.equal(auth.consumePasswordRecovery(), true);
      assert.equal(auth.consumePasswordRecovery(), false);
    });

    it('does not set the recovery latch when setSession fails for recovery', async () => {
      const client = createFakeClient();
      client.setSessionError = { message: 'session rejected' };
      const auth = createAuth(client, createTestDeps({ platform: { OS: 'ios' } }));

      const result = await auth.consumeAuthCallback(
        'reckoner:///?access_token=a&refresh_token=r&type=recovery',
      );

      assert.equal(result.recovery, true);
      assert.equal(result.error, 'session rejected');
      assert.equal(auth.consumePasswordRecovery(), false);
    });
  });

  describe('mapAuthError via AuthPort', () => {
    it('rewrites invalid login credentials to a user-facing message', async () => {
      const client = createFakeClient();
      client.passwordSignInError = { message: 'Invalid login credentials' };
      const auth = createAuth(client, createTestDeps());

      await assert.rejects(
        () => auth.signInWithPassword('user@example.com', 'wrong'),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(err.message, 'That password does not match this account.');
          return true;
        },
      );
    });

    it('passes unrecognized auth errors through', async () => {
      const client = createFakeClient();
      client.passwordSignInError = { message: 'Email rate limit exceeded' };
      const auth = createAuth(client, createTestDeps());

      await assert.rejects(
        () => auth.signInWithPassword('user@example.com', 'x'),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(err.message, 'Email rate limit exceeded');
          return true;
        },
      );
    });
  });
});

import type {
  AuthCallbackResult,
  AuthEvent,
  AuthPort,
  AuthSession,
  OAuthProvider,
  SignInWithProviderResult,
  SignUpResult,
} from '@/src/ports/auth';

export type MemoryOAuthBehavior =
  | { behavior?: 'success' }
  | { behavior: 'cancelled' }
  | { behavior: 'error'; message: string };

export type MemoryAuthOptions = {
  /** Controls `signInWithProvider` outcomes for tests and scaffolding. Defaults to success. */
  oauth?: MemoryOAuthBehavior;
};

/** True when a deep link carries type=recovery in the query or hash (Supabase-style). */
function isRecoveryCallbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url, 'http://localhost');
    if (parsed.searchParams.get('type') === 'recovery') return true;
    const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
    if (hash) return new URLSearchParams(hash).get('type') === 'recovery';
  } catch {
    // Fall through for non-URL strings used in tests.
  }
  return /(?:^|[?#&])type=recovery(?:&|$)/.test(url);
}

/**
 * In-memory auth for UI scaffolding before Supabase is wired.
 * Password-reset *email* send and confirm-email sign-up are no-ops / always
 * signed-in — there is no mailer. Recovery *callback* URLs with type=recovery
 * still adopt a session so the reset-password screen is reachable in E2E.
 */
export function createMemoryAuthAdapter(options: MemoryAuthOptions = {}): AuthPort {
  let session: AuthSession | null = null;
  /** Password from the last password sign-in / update; null after OAuth or sign-out. */
  let currentPassword: string | null = null;
  const listeners = new Set<(s: AuthSession | null, event: AuthEvent) => void>();
  const oauth = options.oauth ?? { behavior: 'success' };

  const emit = (event: AuthEvent) => {
    for (const listener of listeners) listener(session, event);
  };

  return {
    async getSession() {
      return session;
    },
    async signInWithPassword(email, password) {
      session = {
        user: { id: 'local-dev-user', email },
        accessToken: 'memory-token',
      };
      currentPassword = password;
      emit('signed-in');
      return session;
    },
    async signUpWithPassword(email, password): Promise<SignUpResult> {
      await this.signInWithPassword(email, password);
      return { status: 'signed-in' };
    },
    async signInWithProvider(provider: OAuthProvider): Promise<SignInWithProviderResult> {
      if (oauth.behavior === 'cancelled') {
        return { status: 'cancelled' };
      }
      if (oauth.behavior === 'error') {
        return { status: 'error', message: oauth.message };
      }

      const email = provider === 'apple' ? 'apple-user@example.com' : 'google-user@example.com';
      session = {
        user: { id: `memory-${provider}-user`, email },
        accessToken: `memory-${provider}-token`,
      };
      currentPassword = null;
      emit('signed-in');
      return { status: 'signed-in', session };
    },
    async requestPasswordReset() {},
    async reauthenticate(password) {
      if (!session) throw new Error('Sign in to confirm this account.');
      if (!password || password !== currentPassword) {
        throw new Error('That password does not match this account.');
      }
    },
    async updatePassword(password) {
      if (!session) throw new Error('Sign in to update this password.');
      if (!password) throw new Error('Enter a new password.');
      currentPassword = password;
    },
    async consumeAuthCallback(url): Promise<AuthCallbackResult> {
      if (isRecoveryCallbackUrl(url)) {
        session = {
          user: { id: 'local-recovery-user', email: 'recovery@example.com' },
          accessToken: 'memory-recovery-token',
        };
        emit('password-recovery');
        return { session, recovery: true, error: null };
      }
      return { session, recovery: false, error: null };
    },
    consumePasswordRecovery() {
      return false;
    },
    async signOut() {
      session = null;
      currentPassword = null;
      emit('signed-out');
    },
    onAuthStateChange(listener) {
      listeners.add(listener);
      listener(session, session ? 'signed-in' : 'signed-out');
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

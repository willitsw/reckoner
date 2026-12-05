import * as Linking from 'expo-linking';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { getContainer } from '@/src/di/container';
import {
  trackAppSignedIn,
  type AuthProviderAnalytics,
} from '@/src/modules/analytics/activation';
import type {
  AuthSession,
  OAuthProvider,
  SignInWithProviderResult,
  SignUpResult,
} from '@/src/ports/auth';

function authProviderForAnalytics(provider: OAuthProvider | 'email'): AuthProviderAnalytics {
  if (provider === 'email' || provider === 'apple' || provider === 'google') return provider;
  return 'other';
}

type SessionContextValue = {
  session: AuthSession | null;
  loading: boolean;
  /** Set when an email recovery link established a session that still needs a new password. */
  pendingPasswordReset: boolean;
  /** Error from an email link, if the session could not be adopted. */
  callbackError: string | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string) => Promise<SignUpResult>;
  signInWithProvider: (provider: OAuthProvider) => Promise<SignInWithProviderResult>;
  requestPasswordReset: (email: string) => Promise<void>;
  reauthenticate: (password: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { auth, analytics, activationLedger } = useMemo(() => {
    const container = getContainer();
    return {
      auth: container.auth,
      analytics: container.analytics,
      activationLedger: container.activationLedger,
    };
  }, []);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingPasswordReset, setPendingPasswordReset] = useState(false);
  const [callbackError, setCallbackError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    const unsubscribe = auth.onAuthStateChange((next, event) => {
      if (!alive) return;
      if (event === 'password-recovery') setPendingPasswordReset(true);
      setSession(next);
    });

    const adopt = async (url: string) => {
      const result = await auth.consumeAuthCallback(url);
      if (!alive) return;
      if (result.error) setCallbackError(result.error);
      if (result.recovery) setPendingPasswordReset(true);
      if (result.session) setSession(result.session);
    };

    const linking = Linking.addEventListener('url', ({ url }) => {
      void adopt(url);
    });

    void (async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) await adopt(initialUrl);
        const current = await auth.getSession();
        if (!alive) return;
        setSession(current);
        // Supabase emits PASSWORD_RECOVERY on a timeout after init. Wait one
        // turn so a recovery session cannot skip the new-password screen.
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!alive) return;
        if (auth.consumePasswordRecovery()) setPendingPasswordReset(true);
      } catch (e) {
        if (!alive) return;
        setSession(null);
        setCallbackError(e instanceof Error ? e.message : 'Could not restore your session.');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
      unsubscribe();
      linking.remove();
    };
  }, [auth]);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      loading,
      pendingPasswordReset,
      callbackError,
      async signInWithPassword(email, password) {
        setPendingPasswordReset(false);
        const next = await auth.signInWithPassword(email, password);
        // Interactive sign-in only — not session restore on launch.
        await trackAppSignedIn(analytics, activationLedger, {
          userId: next.user.id,
          authProvider: authProviderForAnalytics('email'),
        });
        setSession(next);
      },
      async signUpWithPassword(email, password) {
        const result = await auth.signUpWithPassword(email, password);
        if (result.status === 'signed-in') {
          const next = await auth.getSession();
          if (next) {
            await trackAppSignedIn(analytics, activationLedger, {
              userId: next.user.id,
              authProvider: authProviderForAnalytics('email'),
            });
            setSession(next);
          }
        }
        return result;
      },
      async signInWithProvider(provider) {
        setPendingPasswordReset(false);
        const result = await auth.signInWithProvider(provider);
        if (result.status === 'signed-in') {
          await trackAppSignedIn(analytics, activationLedger, {
            userId: result.session.user.id,
            authProvider: authProviderForAnalytics(provider),
          });
          setSession(result.session);
        }
        return result;
      },
      requestPasswordReset(email) {
        return auth.requestPasswordReset(email);
      },
      reauthenticate(password) {
        return auth.reauthenticate(password);
      },
      async updatePassword(password) {
        await auth.updatePassword(password);
        setPendingPasswordReset(false);
      },
      async signOut() {
        setPendingPasswordReset(false);
        await auth.signOut();
      },
    }),
    [
      auth,
      analytics,
      activationLedger,
      session,
      loading,
      pendingPasswordReset,
      callbackError,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}

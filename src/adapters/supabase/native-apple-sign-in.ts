import type { AuthSession, SignInWithProviderResult } from '@/src/ports/auth';

/** Credential fields we need from native Sign in with Apple. */
export type AppleAuthCredential = {
  identityToken: string | null;
};

/**
 * Narrow seam over expo-apple-authentication (or a test double).
 * Feature UI never imports this — only the Supabase Auth adapter.
 */
export type AppleNativeAuth = {
  isAvailableAsync(): Promise<boolean>;
  signInAsync(options: { nonce: string }): Promise<AppleAuthCredential>;
};

export type ExchangeAppleIdToken = (input: {
  token: string;
  nonce: string;
}) => Promise<{ status: 'signed-in'; session: AuthSession } | { status: 'error'; message: string }>;

export type NativeAppleSignInResult =
  | SignInWithProviderResult
  | { status: 'unavailable' };

export type NativeAppleSignInDeps = {
  appleAuth: AppleNativeAuth;
  exchangeIdToken: ExchangeAppleIdToken;
  createNonce: () => string;
  hashNonce: (raw: string) => Promise<string>;
};

function isAppleCancelError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code: unknown }).code) : '';
  return code === 'ERR_REQUEST_CANCELED' || code === 'ERR_CANCELED';
}

/**
 * Native iOS Sign in with Apple → identity token exchange.
 * Sends a SHA-256 hashed nonce to Apple and the raw nonce to the IdP exchange
 * (Supabase `signInWithIdToken`) so a captured token cannot be replayed.
 */
export async function completeNativeAppleSignIn(
  deps: NativeAppleSignInDeps,
): Promise<NativeAppleSignInResult> {
  if (!(await deps.appleAuth.isAvailableAsync())) {
    return { status: 'unavailable' };
  }

  const rawNonce = deps.createNonce();
  const hashedNonce = await deps.hashNonce(rawNonce);

  let credential: AppleAuthCredential;
  try {
    credential = await deps.appleAuth.signInAsync({ nonce: hashedNonce });
  } catch (error) {
    if (isAppleCancelError(error)) return { status: 'cancelled' };
    const message =
      error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : 'Sign in with Apple failed.';
    return { status: 'error', message };
  }

  if (!credential.identityToken) {
    return { status: 'error', message: 'Apple did not return an identity token.' };
  }

  return deps.exchangeIdToken({
    token: credential.identityToken,
    nonce: rawNonce,
  });
}

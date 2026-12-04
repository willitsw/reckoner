# Supabase adapters

Auth, account profile, and Storage media. Feature UI talks to ports only; wire these in `src/di/container.ts`.

## Sign in with Apple (iOS)

App code is already wired: on iOS, `AuthPort.signInWithProvider('apple')` uses native Sign in with Apple (`expo-apple-authentication`) and exchanges the identity token with Supabase via `signInWithIdToken`. Google stays on the WebBrowser OAuth path. Apple is hidden on web/Android (`oauthProvidersForPlatform`).

You still need Apple Developer + Supabase dashboard config before the button works on a device.

### 1. Apple Developer

1. Open [Identifiers](https://developer.apple.com/account/resources/identifiers/list) → App IDs.
2. Create or edit the App ID for bundle ID **`com.reckoner.app`** (matches `app.json`).
3. Enable capability **Sign in with Apple**. Leave Server-to-Server Notification Endpoint blank (Supabase does not use it yet).
4. Save. If you change capabilities on an existing App ID, rebuild the iOS binary afterward.

Native-only Apple sign-in does **not** require a Services ID, `.p8` key, or client secret. Those are only for browser OAuth (Apple on web, or the rare native-unavailable fallback).

### 2. Supabase Auth → Apple

1. Dashboard → **Authentication** → **Providers** → **Apple** → enable.
2. **Client IDs**: add `com.reckoner.app` (comma-separated if you also use variants like `com.reckoner.app.dev`).
3. Leave **Secret Key** empty for native-only. Empty is valid; do not paste a raw `.p8` file.
4. **Authentication** → **URL Configuration**: allowlist deep links already noted in `.env.example`:
   - `reckoner://**`
   - `http://localhost:8081/**`
   - deployed web origin, if any

Official reference: [Supabase Sign in with Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple).

### 3. Local app env + rebuild

```bash
cp .env.example .env
# Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npx expo run:ios --device
```

`usesAppleSignIn` and the `expo-apple-authentication` plugin are already in `app.json`. A fresh native build is required after entitlement changes — do not use Expo Go for this path.

### 4. Verify

1. On a physical iPhone (or simulator signed into an Apple ID), open the sign-in screen.
2. Tap **Continue with Apple**.
3. After success, the user appears under Supabase **Authentication → Users** with an Apple identity.

### Optional: browser OAuth fallback

If native Apple is unavailable, the adapter falls through to WebBrowser `signInWithOAuth`. That path needs a Services ID, Return URLs on `https://<project-ref>.supabase.co/auth/v1/callback`, a signing key (`.p8`), and a JWT secret in Supabase — plus 6-month secret rotation. Prefer fixing native availability instead of relying on this.

## Tests

- `tests/native-apple-sign-in.test.ts` — nonce + IdToken exchange seams
- `tests/supabase-auth.test.ts` — AuthPort including Apple-on-web guard and browser OAuth fallthrough when native is marked unavailable

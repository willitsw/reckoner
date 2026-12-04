import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createExpoBiometricAdapter,
  type BiometricLocalAuth,
  type BiometricPlatform,
  type BiometricStorage,
  type ExpoBiometricAdapterOptions,
} from '../src/adapters/expo/biometric';

const LOCK_KEY = 'reckoner.app-lock';

const AuthenticationType = {
  FINGERPRINT: 1,
  FACIAL_RECOGNITION: 2,
} as const;

type FakeLocalAuth = BiometricLocalAuth & {
  hasHardware: boolean;
  enrolled: boolean;
  types: number[];
  authenticateResult: { success: boolean };
  authenticateCalls: Array<{
    promptMessage: string;
    cancelLabel: string;
    disableDeviceFallback: boolean;
  }>;
};

function createFakeLocalAuth(overrides: Partial<FakeLocalAuth> = {}): FakeLocalAuth {
  const fake: FakeLocalAuth = {
    AuthenticationType,
    hasHardware: overrides.hasHardware ?? true,
    enrolled: overrides.enrolled ?? true,
    types: overrides.types ?? [AuthenticationType.FACIAL_RECOGNITION],
    authenticateResult: overrides.authenticateResult ?? { success: true },
    authenticateCalls: [],
    async hasHardwareAsync() {
      return fake.hasHardware;
    },
    async isEnrolledAsync() {
      return fake.enrolled;
    },
    async supportedAuthenticationTypesAsync() {
      return fake.types;
    },
    async authenticateAsync(options) {
      fake.authenticateCalls.push(options);
      return fake.authenticateResult;
    },
  };
  return fake;
}

function createFakeStorage(initial: Record<string, string> = {}): BiometricStorage & {
  map: Map<string, string>;
} {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async getItem(key) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
  };
}

function createAdapter(overrides: {
  platform?: BiometricPlatform;
  localAuth?: FakeLocalAuth;
  storage?: BiometricStorage;
} = {}) {
  const localAuth = overrides.localAuth ?? createFakeLocalAuth();
  const storage = overrides.storage ?? createFakeStorage();
  const options: ExpoBiometricAdapterOptions = {
    platform: overrides.platform ?? { OS: 'ios' },
    localAuth,
    storage,
  };
  return { adapter: createExpoBiometricAdapter(options), localAuth, storage };
}

describe('Expo BiometricPort adapter', () => {
  describe('availability mapping', () => {
    it('is unavailable on web without probing hardware', async () => {
      const localAuth = createFakeLocalAuth({ hasHardware: true, enrolled: true });
      const { adapter } = createAdapter({ platform: { OS: 'web' }, localAuth });

      assert.equal(await adapter.isAvailable(), false);
      assert.equal(localAuth.authenticateCalls.length, 0);
    });

    it('requires both hardware and enrollment', async () => {
      const noHardware = createFakeLocalAuth({ hasHardware: false, enrolled: true });
      assert.equal(
        await createAdapter({ localAuth: noHardware }).adapter.isAvailable(),
        false,
      );

      const notEnrolled = createFakeLocalAuth({ hasHardware: true, enrolled: false });
      assert.equal(
        await createAdapter({ localAuth: notEnrolled }).adapter.isAvailable(),
        false,
      );

      const ready = createFakeLocalAuth({ hasHardware: true, enrolled: true });
      assert.equal(await createAdapter({ localAuth: ready }).adapter.isAvailable(), true);
    });

    it('maps facial recognition to Face ID on iOS and face unlock on Android', async () => {
      const localAuth = createFakeLocalAuth({
        types: [AuthenticationType.FACIAL_RECOGNITION],
      });

      assert.equal(
        await createAdapter({ platform: { OS: 'ios' }, localAuth }).adapter.label(),
        'Face ID',
      );
      assert.equal(
        await createAdapter({ platform: { OS: 'android' }, localAuth }).adapter.label(),
        'face unlock',
      );
    });

    it('maps fingerprint to Touch ID on iOS and fingerprint on Android', async () => {
      const localAuth = createFakeLocalAuth({
        types: [AuthenticationType.FINGERPRINT],
      });

      assert.equal(
        await createAdapter({ platform: { OS: 'ios' }, localAuth }).adapter.label(),
        'Touch ID',
      );
      assert.equal(
        await createAdapter({ platform: { OS: 'android' }, localAuth }).adapter.label(),
        'fingerprint',
      );
    });

    it('falls back to biometrics when types are empty or web', async () => {
      const empty = createFakeLocalAuth({ types: [] });
      assert.equal(
        await createAdapter({ platform: { OS: 'ios' }, localAuth: empty }).adapter.label(),
        'biometrics',
      );
      assert.equal(
        await createAdapter({
          platform: { OS: 'web' },
          localAuth: createFakeLocalAuth(),
        }).adapter.label(),
        'biometrics',
      );
    });
  });

  describe('stored preference read/write', () => {
    it('reads the lock preference only when the device can lock', async () => {
      const storage = createFakeStorage({ [LOCK_KEY]: '1' });
      const unavailable = createFakeLocalAuth({ hasHardware: false, enrolled: false });

      assert.equal(
        await createAdapter({ localAuth: unavailable, storage }).adapter.isLockEnabled(),
        false,
      );
      assert.equal(storage.map.get(LOCK_KEY), '1');

      const available = createFakeLocalAuth({ hasHardware: true, enrolled: true });
      assert.equal(
        await createAdapter({ localAuth: available, storage }).adapter.isLockEnabled(),
        true,
      );
    });

    it('treats a missing or non-1 preference as disabled', async () => {
      const storage = createFakeStorage({ [LOCK_KEY]: '0' });
      const localAuth = createFakeLocalAuth();

      assert.equal(
        await createAdapter({ localAuth, storage }).adapter.isLockEnabled(),
        false,
      );

      storage.map.delete(LOCK_KEY);
      assert.equal(
        await createAdapter({ localAuth, storage }).adapter.isLockEnabled(),
        false,
      );
    });

    it('persists enable as 1 and clears on disable', async () => {
      const storage = createFakeStorage();
      const { adapter } = createAdapter({ storage });

      await adapter.setLockEnabled(true);
      assert.equal(storage.map.get(LOCK_KEY), '1');
      assert.equal(await adapter.isLockEnabled(), true);

      await adapter.setLockEnabled(false);
      assert.equal(storage.map.has(LOCK_KEY), false);
      assert.equal(await adapter.isLockEnabled(), false);
    });

    it('refuses to enable when biometrics are unavailable', async () => {
      const storage = createFakeStorage();
      const localAuth = createFakeLocalAuth({ hasHardware: false, enrolled: false });
      const { adapter } = createAdapter({ localAuth, storage });

      await assert.rejects(
        () => adapter.setLockEnabled(true),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(err.message, 'Biometrics are not available on this device.');
          return true;
        },
      );
      assert.equal(storage.map.has(LOCK_KEY), false);

      // Disable is always allowed so a stale preference can be cleared.
      storage.map.set(LOCK_KEY, '1');
      await adapter.setLockEnabled(false);
      assert.equal(storage.map.has(LOCK_KEY), false);
    });
  });

  describe('authenticate', () => {
    it('short-circuits to success on web', async () => {
      const localAuth = createFakeLocalAuth({ authenticateResult: { success: false } });
      const { adapter } = createAdapter({ platform: { OS: 'web' }, localAuth });

      assert.equal(await adapter.authenticate('Unlock'), true);
      assert.equal(localAuth.authenticateCalls.length, 0);
    });

    it('forwards the prompt and returns the native success flag', async () => {
      const localAuth = createFakeLocalAuth({ authenticateResult: { success: true } });
      const { adapter } = createAdapter({ localAuth });

      assert.equal(await adapter.authenticate('Unlock with Face ID'), true);
      assert.deepEqual(localAuth.authenticateCalls[0], {
        promptMessage: 'Unlock with Face ID',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });

      localAuth.authenticateResult = { success: false };
      assert.equal(await adapter.authenticate(), false);
      assert.equal(localAuth.authenticateCalls[1]?.promptMessage, 'Unlock Reckoner');
    });
  });
});

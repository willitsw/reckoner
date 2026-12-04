import type { BiometricPort } from '@/src/ports/biometric';

const LOCK_KEY = 'reckoner.app-lock';

/** Narrow Platform surface used by the biometric adapter (injectable for tests). */
export type BiometricPlatform = { OS: string };

/** Narrow expo-local-authentication surface (injectable for tests). */
export type BiometricLocalAuth = {
  AuthenticationType: {
    FACIAL_RECOGNITION: number;
    FINGERPRINT: number;
  };
  hasHardwareAsync: () => Promise<boolean>;
  isEnrolledAsync: () => Promise<boolean>;
  supportedAuthenticationTypesAsync: () => Promise<number[]>;
  authenticateAsync: (options: {
    promptMessage: string;
    cancelLabel: string;
    disableDeviceFallback: boolean;
  }) => Promise<{ success: boolean }>;
};

/**
 * Preference store for the app-lock flag.
 * Production uses AsyncStorage; injectable so Node tests never load the native module.
 */
export type BiometricStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type ExpoBiometricAdapterOptions = {
  platform?: BiometricPlatform;
  localAuth?: BiometricLocalAuth;
  storage?: BiometricStorage;
};

function defaultPlatform(): BiometricPlatform {
  // Lazy require so Node tests that inject `platform` never load react-native.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('react-native').Platform as BiometricPlatform;
}

function defaultLocalAuth(): BiometricLocalAuth {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-local-authentication') as BiometricLocalAuth;
}

function defaultStorage(): BiometricStorage {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@react-native-async-storage/async-storage').default as BiometricStorage;
}

/**
 * Expo biometrics adapter. Feature code must call BiometricPort — never
 * expo-local-authentication or AsyncStorage directly.
 *
 * Platform / localAuth / storage are injectable so Node tests can drive
 * availability mapping and preference persistence without native modules.
 */
export function createExpoBiometricAdapter(
  options: ExpoBiometricAdapterOptions = {},
): BiometricPort {
  const platform = options.platform ?? defaultPlatform();
  const localAuth = options.localAuth ?? defaultLocalAuth();
  const storage = options.storage ?? defaultStorage();

  async function deviceCanLock() {
    if (platform.OS === 'web') return false;
    const hasHardware = await localAuth.hasHardwareAsync();
    const enrolled = await localAuth.isEnrolledAsync();
    return hasHardware && enrolled;
  }

  return {
    isAvailable: deviceCanLock,

    async label() {
      if (platform.OS === 'web') return 'biometrics';
      const types = await localAuth.supportedAuthenticationTypesAsync();
      if (types.includes(localAuth.AuthenticationType.FACIAL_RECOGNITION)) {
        return platform.OS === 'ios' ? 'Face ID' : 'face unlock';
      }
      if (types.includes(localAuth.AuthenticationType.FINGERPRINT)) {
        return platform.OS === 'ios' ? 'Touch ID' : 'fingerprint';
      }
      return 'biometrics';
    },

    async isLockEnabled() {
      if (!(await deviceCanLock())) return false;
      return (await storage.getItem(LOCK_KEY)) === '1';
    },

    async setLockEnabled(enabled) {
      if (enabled && !(await deviceCanLock())) {
        throw new Error('Biometrics are not available on this device.');
      }
      if (enabled) await storage.setItem(LOCK_KEY, '1');
      else await storage.removeItem(LOCK_KEY);
    },

    async authenticate(promptMessage = 'Unlock Reckoner') {
      if (platform.OS === 'web') return true;
      const result = await localAuth.authenticateAsync({
        promptMessage,
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });
      return result.success;
    },
  };
}

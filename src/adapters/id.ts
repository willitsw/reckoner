type ExpoUuidHost = {
  expo?: {
    uuidv4?: () => string;
  };
};

/**
 * Client-minted id. Browsers and Node expose `crypto.randomUUID`.
 * Hermes does not; Expo installs `global.expo.uuidv4` from the OS UUID generator.
 * Returns null when neither is available (PowerSync then asks SQLite for `uuid()`).
 */
export function createId(): string | null {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  const expo = (globalThis as ExpoUuidHost).expo;
  if (typeof expo?.uuidv4 === 'function') {
    return expo.uuidv4();
  }

  return null;
}

/**
 * Session-local first-flag ledger for activation analytics.
 * Survives for the lifetime of the app process / test harness.
 * Durable first-completion across reinstalls needs completed-run persistence later.
 */
export type ActivationLedger = {
  /** True the first time `(userId, key)` is claimed; false afterwards. */
  claimFirst(userId: string, key: string): boolean;
  reset(): void;
};

export function createMemoryActivationLedger(): ActivationLedger {
  const seen = new Set<string>();

  return {
    claimFirst(userId, key) {
      const token = `${userId}\0${key}`;
      if (seen.has(token)) return false;
      seen.add(token);
      return true;
    },
    reset() {
      seen.clear();
    },
  };
}

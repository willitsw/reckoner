import type {
  EarlyAccessSignupInput,
  EarlyAccessSignupPort,
  EarlyAccessSignupRecord,
} from '@/src/ports/early-access-signup';

function newId(): string {
  return `eas_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** In-memory waitlist store for tests and local UI without an API URL. */
export function createMemoryEarlyAccessSignupAdapter(): EarlyAccessSignupPort {
  const records: EarlyAccessSignupRecord[] = [];

  return {
    async submit(input: EarlyAccessSignupInput): Promise<EarlyAccessSignupRecord> {
      const record: EarlyAccessSignupRecord = {
        ...input,
        id: newId(),
        createdAt: new Date().toISOString(),
      };
      records.push(record);
      return record;
    },

    async list(): Promise<EarlyAccessSignupRecord[]> {
      return [...records];
    },
  };
}

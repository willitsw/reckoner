import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type {
  EarlyAccessSignupInput,
  EarlyAccessSignupPort,
  EarlyAccessSignupRecord,
} from '../../src/ports/early-access-signup';

function newId(): string {
  return `eas_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export type JsonlEarlyAccessOptions = {
  filePath: string;
};

/**
 * Append-only JSONL store used by the in-repo early-access HTTP API.
 * Reliable on a single host; swap for a cloud adapter behind the same port later.
 */
export function createJsonlEarlyAccessSignupAdapter(
  options: JsonlEarlyAccessOptions,
): EarlyAccessSignupPort {
  const { filePath } = options;

  async function ensureParent(): Promise<void> {
    await mkdir(dirname(filePath), { recursive: true });
  }

  async function readAll(): Promise<EarlyAccessSignupRecord[]> {
    try {
      const raw = await readFile(filePath, 'utf8');
      if (!raw.trim()) return [];
      return raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as EarlyAccessSignupRecord);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === 'ENOENT') return [];
      throw error;
    }
  }

  return {
    async submit(input: EarlyAccessSignupInput): Promise<EarlyAccessSignupRecord> {
      await ensureParent();
      const record: EarlyAccessSignupRecord = {
        ...input,
        id: newId(),
        createdAt: new Date().toISOString(),
      };
      await appendFile(filePath, `${JSON.stringify(record)}\n`, 'utf8');
      return record;
    },

    async list(): Promise<EarlyAccessSignupRecord[]> {
      return readAll();
    },
  };
}

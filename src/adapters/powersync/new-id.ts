import type { CommonPowerSyncDatabase } from '@powersync/common';

import { createId } from '@/src/adapters/id';

/**
 * Client-minted primary key. Web Crypto or Expo's native uuid when the
 * runtime provides one; otherwise PowerSync SQLite `uuid()`.
 */
export async function newId(db: CommonPowerSyncDatabase): Promise<string> {
  const direct = createId();
  if (direct) return direct;

  const row = await db.getOptional<{ id: string }>('SELECT uuid() AS id');
  if (!row?.id) {
    throw new Error('Could not create an id.');
  }
  return row.id;
}

import { PowerSyncDatabase } from '@powersync/web';
import type { CommonPowerSyncDatabase } from '@powersync/common';

import { AppSchema } from './schema';

/**
 * Metro can't bundle PowerSync's default workers (they `import()` lazy chunks, and
 * Metro's chunk loader doesn't exist inside workers). Serve the prebuilt worker from
 * `public/@powersync` instead; generate it with `npm run powersync:copy-assets`.
 */
const POWERSYNC_WORKER_URL = '/@powersync/worker.js';

export async function openPlatformPowerSyncDatabase(): Promise<CommonPowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: {
      dbFilename: 'reckoner.db',
      worker: POWERSYNC_WORKER_URL,
    },
    sync: {
      worker: POWERSYNC_WORKER_URL,
    },
  });
  await db.init();
  return db;
}

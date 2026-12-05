import type { CommonPowerSyncDatabase } from '@powersync/common';
import { PowerSyncDatabase } from '@powersync/web';

import { AppSchema } from './schema';
import { webPowerSyncWorkerOptions } from './web-workers';

export async function openPlatformPowerSyncDatabase(): Promise<CommonPowerSyncDatabase> {
  const workers = webPowerSyncWorkerOptions();
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: workers.database,
    sync: workers.sync,
  });
  await db.init();
  return db;
}

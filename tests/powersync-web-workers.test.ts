import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  POWERSYNC_WEB_WORKER_URL,
  webPowerSyncWorkerOptions,
} from '../src/adapters/powersync/web-workers';

/**
 * Expo/Metro web cannot rewrite `new URL('./worker.js', import.meta.url)`.
 * PowerSync docs require a static worker under public/ + metro export condition.
 * Without that, opening the web DB throws: Failed to construct 'URL': Invalid base URL.
 */
describe('PowerSync web workers (Expo / Metro)', () => {
  it('configures DB and sync workers to the static public asset path', () => {
    const options = webPowerSyncWorkerOptions();
    assert.equal(POWERSYNC_WEB_WORKER_URL, '/@powersync/worker.js');
    assert.equal(options.database.dbFilename, 'reckoner.db');
    assert.equal(options.database.worker, POWERSYNC_WEB_WORKER_URL);
    assert.equal(options.sync.worker, POWERSYNC_WEB_WORKER_URL);
  });

  it('ships the bundled worker under public/@powersync for Expo static hosting', () => {
    const workerPath = path.join(process.cwd(), 'public', '@powersync', 'worker.js');
    assert.ok(
      fs.existsSync(workerPath),
      `missing ${workerPath}; run npm run powersync:web-assets`,
    );
  });

  it('asks Metro to resolve @powersync/web with the react-native-web export condition', () => {
    const config = require('../metro.config.js') as {
      resolver?: { unstable_conditionsByPlatform?: { web?: string[] } };
    };
    const webConditions = config.resolver?.unstable_conditionsByPlatform?.web ?? [];
    assert.ok(
      webConditions.includes('react-native-web'),
      'metro.config.js must push react-native-web onto unstable_conditionsByPlatform.web',
    );
  });
});

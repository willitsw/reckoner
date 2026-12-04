/**
 * Expo / Metro web cannot rewrite `new URL('./worker.js', import.meta.url)`.
 * Serve the pre-bundled worker from `public/@powersync` (see `powersync:web-assets`)
 * and pass these URLs into `@powersync/web` instead of relying on the default worker.
 *
 * @see https://docs.powersync.com/client-sdk-references/react-native-and-expo/react-native-web-support
 */
export const POWERSYNC_WEB_WORKER_URL = '/@powersync/worker.js';

export function webPowerSyncWorkerOptions() {
  return {
    database: {
      dbFilename: 'reckoner.db',
      worker: POWERSYNC_WEB_WORKER_URL,
    },
    sync: {
      worker: POWERSYNC_WEB_WORKER_URL,
    },
  } as const;
}

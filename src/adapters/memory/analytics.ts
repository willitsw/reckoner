import type {
  AnalyticsEventName,
  AnalyticsIdentifyTraits,
  AnalyticsPort,
  AnalyticsProperties,
} from '@/src/ports/analytics';

export type RecordedAnalyticsEvent = {
  name: string;
  properties: AnalyticsProperties;
};

export type RecordedAnalyticsIdentify = {
  userId: string;
  traits?: AnalyticsIdentifyTraits;
};

export type MemoryAnalyticsAdapter = AnalyticsPort & {
  readonly events: readonly RecordedAnalyticsEvent[];
  readonly identifies: readonly RecordedAnalyticsIdentify[];
  clear(): void;
};

/** In-memory recorder for behavioral tests — no network, no credentials. */
export function createMemoryAnalyticsAdapter(): MemoryAnalyticsAdapter {
  const events: RecordedAnalyticsEvent[] = [];
  const identifies: RecordedAnalyticsIdentify[] = [];

  return {
    get events() {
      return events;
    },
    get identifies() {
      return identifies;
    },
    clear() {
      events.length = 0;
      identifies.length = 0;
    },
    async track(event: AnalyticsEventName | string, properties: AnalyticsProperties = {}) {
      events.push({ name: event, properties: { ...properties } });
    },
    async identify(userId: string, traits?: AnalyticsIdentifyTraits) {
      identifies.push({ userId, traits: traits ? { ...traits } : undefined });
    },
  };
}

/** Drops all events. Safe default when no vendor is configured. */
export function createNoOpAnalyticsAdapter(): AnalyticsPort {
  return {
    async track() {},
    async identify() {},
  };
}

type ConsoleAnalyticsOptions = {
  /** Injectable logger for tests; defaults to console.debug. */
  log?: (message: string, payload?: unknown) => void;
};

/**
 * Local-dev adapter: logs track/identify to the console.
 * Does not send production analytics or require credentials.
 */
export function createConsoleAnalyticsAdapter(
  options: ConsoleAnalyticsOptions = {},
): AnalyticsPort {
  const log = options.log ?? ((message, payload) => console.debug(message, payload));

  return {
    async track(event, properties = {}) {
      log('[analytics] track', { event, properties });
    },
    async identify(userId, traits) {
      log('[analytics] identify', { userId, traits });
    },
  };
}

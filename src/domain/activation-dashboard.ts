/**
 * Pure activation-funnel report helpers (METRICS-005).
 *
 * Operates on AnalyticsPort-shaped event + identify records (e.g. memory
 * adapter exports or a vendor dump mapped to taxonomy names). No vendor SDK.
 *
 * Definitions: docs/activation-dashboard.md
 */

import type {
  AnalyticsIdentifyTraits,
  AnalyticsProperties,
} from '@/src/ports/analytics';
import { HOBBY_WEDGES, type HobbyWedge } from '@/src/domain/growth-attribution';

export type ActivationLedgerEvent = {
  name: string;
  properties: AnalyticsProperties;
};

export type ActivationIdentifyRecord = {
  userId: string;
  traits?: AnalyticsIdentifyTraits;
};

export type ActivationDashboardFilter = {
  /** Taxonomy hobby_wedge; omit or `all` for every wedge. */
  hobbyWedge?: HobbyWedge | 'all';
  /** Growth channel (`channel` / explicit source); omit or `all` for every channel. */
  channel?: string | 'all';
};

export type SignupSourceHobbyRow = {
  channel: string;
  hobbyWedge: HobbyWedge | string;
  count: number;
};

export type ActivationFunnelReport = {
  filter: {
    hobbyWedge: HobbyWedge | 'all';
    channel: string;
  };
  /** `landing_signup_completed` counts by channel × hobby_wedge (filter applied). */
  signupsBySourceHobby: SignupSourceHobbyRow[];
  /** Total completed landing signups in the filtered cohort. */
  signupCount: number;
  /** Distinct users with `process_created` in the filtered cohort. */
  processCreatedUsers: number;
  /** Distinct users with `run_opened` in the filtered cohort. */
  runOpenedUsers: number;
  /** Distinct users with `run_completed` in the filtered cohort. */
  runCompletedUsers: number;
  /**
   * signup → process-created.
   * Person-level when identify links `anonymous_id`; otherwise cohort rate
   * (filtered process users / filtered signups). Null when denominator is 0.
   */
  signupToProcessCreatedRate: number | null;
  /** process-created → run-opened among process creators. Null when denom 0. */
  processCreatedToRunOpenedRate: number | null;
  /** run-opened → run-completed among run openers. Null when denom 0. */
  runOpenedToRunCompletedRate: number | null;
  /** Distinct users with `run_started_again`. */
  repeatedRunUsers: number;
  /** Distinct users with `process_included`. */
  nestedIncludeUsers: number;
  /** Total `process_included` events (edges created). */
  nestedIncludeEvents: number;
  /**
   * Users who both signed up (via anonymous_id join) and created a process.
   * Empty when no identify↔signup joins are possible.
   */
  activatedFromSignupUsers: number;
};

function asString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function propString(props: AnalyticsProperties, key: string): string | null {
  return asString(props[key]);
}

function traitString(traits: AnalyticsIdentifyTraits | undefined, key: string): string | null {
  if (!traits) return null;
  return asString(traits[key]);
}

function normalizeHobby(value: string | null | undefined): string {
  return asString(value) ?? 'unknown';
}

function normalizeChannel(value: string | null | undefined): string {
  return asString(value) ?? 'unknown';
}

function matchesFilter(
  hobby: string,
  channel: string,
  filter: ActivationDashboardFilter,
): boolean {
  const hobbyFilter = filter.hobbyWedge ?? 'all';
  const channelFilter = filter.channel ?? 'all';
  if (hobbyFilter !== 'all' && hobby !== hobbyFilter) return false;
  if (channelFilter !== 'all' && channel !== channelFilter) return false;
  return true;
}

function rate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return numerator / denominator;
}

/** Latest identify traits win per user_id. */
export function indexUserTraits(
  identifies: readonly ActivationIdentifyRecord[],
): Map<string, AnalyticsIdentifyTraits> {
  const map = new Map<string, AnalyticsIdentifyTraits>();
  for (const row of identifies) {
    map.set(row.userId, row.traits ? { ...row.traits } : {});
  }
  return map;
}

/**
 * Resolve a user's hobby_wedge / channel for filtering.
 * Prefer identify traits; fall back to unknown.
 */
export function userCohort(
  userId: string,
  traitsByUser: Map<string, AnalyticsIdentifyTraits>,
): { hobbyWedge: string; channel: string; anonymousId: string | null } {
  const traits = traitsByUser.get(userId);
  return {
    hobbyWedge: normalizeHobby(traitString(traits, 'hobby_wedge')),
    channel: normalizeChannel(traitString(traits, 'channel')),
    anonymousId: traitString(traits, 'anonymous_id'),
  };
}

/** Group `landing_signup_completed` by channel × hobby_wedge. */
export function groupLandingSignupsBySourceHobby(
  events: readonly ActivationLedgerEvent[],
  filter: ActivationDashboardFilter = {},
): SignupSourceHobbyRow[] {
  const counts = new Map<string, SignupSourceHobbyRow>();

  for (const event of events) {
    if (event.name !== 'landing_signup_completed') continue;
    const channel = normalizeChannel(
      propString(event.properties, 'channel') ??
        propString(event.properties, 'utm_source'),
    );
    const hobbyWedge = normalizeHobby(propString(event.properties, 'hobby_wedge'));
    if (!matchesFilter(hobbyWedge, channel, filter)) continue;

    const key = `${channel}\0${hobbyWedge}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { channel, hobbyWedge, count: 1 });
    }
  }

  return [...counts.values()].sort((a, b) => {
    if (a.channel !== b.channel) return a.channel.localeCompare(b.channel);
    return String(a.hobbyWedge).localeCompare(String(b.hobbyWedge));
  });
}

function distinctUsersForEvent(
  events: readonly ActivationLedgerEvent[],
  eventName: string,
  traitsByUser: Map<string, AnalyticsIdentifyTraits>,
  filter: ActivationDashboardFilter,
): Set<string> {
  const users = new Set<string>();
  for (const event of events) {
    if (event.name !== eventName) continue;
    const userId = propString(event.properties, 'user_id');
    if (!userId) continue;
    const cohort = userCohort(userId, traitsByUser);
    if (!matchesFilter(cohort.hobbyWedge, cohort.channel, filter)) continue;
    users.add(userId);
  }
  return users;
}

function countEvents(
  events: readonly ActivationLedgerEvent[],
  eventName: string,
  traitsByUser: Map<string, AnalyticsIdentifyTraits>,
  filter: ActivationDashboardFilter,
): number {
  let count = 0;
  for (const event of events) {
    if (event.name !== eventName) continue;
    const userId = propString(event.properties, 'user_id');
    if (!userId) continue;
    const cohort = userCohort(userId, traitsByUser);
    if (!matchesFilter(cohort.hobbyWedge, cohort.channel, filter)) continue;
    count += 1;
  }
  return count;
}

/**
 * Build the first activation dashboard report from taxonomy events + identify
 * records. Safe on empty input; never throws on missing attribution.
 */
export function buildActivationFunnelReport(
  events: readonly ActivationLedgerEvent[],
  identifies: readonly ActivationIdentifyRecord[] = [],
  filter: ActivationDashboardFilter = {},
): ActivationFunnelReport {
  const traitsByUser = indexUserTraits(identifies);
  const signupsBySourceHobby = groupLandingSignupsBySourceHobby(events, filter);
  const signupCount = signupsBySourceHobby.reduce((sum, row) => sum + row.count, 0);

  const processCreatedUsers = distinctUsersForEvent(
    events,
    'process_created',
    traitsByUser,
    filter,
  );
  const runOpenedUsers = distinctUsersForEvent(events, 'run_opened', traitsByUser, filter);
  const runCompletedUsers = distinctUsersForEvent(
    events,
    'run_completed',
    traitsByUser,
    filter,
  );
  const repeatedRunUsers = distinctUsersForEvent(
    events,
    'run_started_again',
    traitsByUser,
    filter,
  );
  const nestedIncludeUsers = distinctUsersForEvent(
    events,
    'process_included',
    traitsByUser,
    filter,
  );
  const nestedIncludeEvents = countEvents(
    events,
    'process_included',
    traitsByUser,
    filter,
  );

  // Person-level signup → process via anonymous_id on identify.
  const signupAnonymousIds = new Set<string>();
  for (const event of events) {
    if (event.name !== 'landing_signup_completed') continue;
    const channel = normalizeChannel(
      propString(event.properties, 'channel') ??
        propString(event.properties, 'utm_source'),
    );
    const hobbyWedge = normalizeHobby(propString(event.properties, 'hobby_wedge'));
    if (!matchesFilter(hobbyWedge, channel, filter)) continue;
    const anonymousId = propString(event.properties, 'anonymous_id');
    if (anonymousId) signupAnonymousIds.add(anonymousId);
  }

  const userByAnonymousId = new Map<string, string>();
  for (const [userId, traits] of traitsByUser) {
    const anonymousId = traitString(traits, 'anonymous_id');
    if (anonymousId) userByAnonymousId.set(anonymousId, userId);
  }

  let activatedFromSignupUsers = 0;
  let joinedSignupUsers = 0;
  for (const anonymousId of signupAnonymousIds) {
    const userId = userByAnonymousId.get(anonymousId);
    if (!userId) continue;
    joinedSignupUsers += 1;
    if (processCreatedUsers.has(userId)) activatedFromSignupUsers += 1;
  }

  const signupToProcessCreatedRate =
    joinedSignupUsers > 0
      ? rate(activatedFromSignupUsers, joinedSignupUsers)
      : rate(processCreatedUsers.size, signupCount);

  const processCreatedToRunOpenedRate = rate(
    [...processCreatedUsers].filter((id) => runOpenedUsers.has(id)).length,
    processCreatedUsers.size,
  );
  const runOpenedToRunCompletedRate = rate(
    [...runOpenedUsers].filter((id) => runCompletedUsers.has(id)).length,
    runOpenedUsers.size,
  );

  return {
    filter: {
      hobbyWedge: filter.hobbyWedge ?? 'all',
      channel: filter.channel ?? 'all',
    },
    signupsBySourceHobby,
    signupCount,
    processCreatedUsers: processCreatedUsers.size,
    runOpenedUsers: runOpenedUsers.size,
    runCompletedUsers: runCompletedUsers.size,
    signupToProcessCreatedRate,
    processCreatedToRunOpenedRate,
    runOpenedToRunCompletedRate,
    repeatedRunUsers: repeatedRunUsers.size,
    nestedIncludeUsers: nestedIncludeUsers.size,
    nestedIncludeEvents,
    activatedFromSignupUsers,
  };
}

/** Hobby wedges the weekly dashboard should expose as filter chips. */
export const ACTIVATION_DASHBOARD_HOBBY_FILTERS: readonly (HobbyWedge | 'all')[] = [
  'all',
  ...HOBBY_WEDGES,
];

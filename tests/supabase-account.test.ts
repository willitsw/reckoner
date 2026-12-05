import assert from 'node:assert/strict';
import { afterEach, before, describe, it, mock } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DISPLAY_NAME_MAX_LENGTH } from '../src/domain/display-name';
import type { Account } from '../src/domain/types';
import type { AccountPort } from '../src/ports/account';

type SessionUser = {
  id: string;
  email?: string | null;
  created_at?: string;
};

type ProfileRow = {
  display_name: string | null;
  plan: string | null;
  created_at: string | null;
};

type MemoryStorage = {
  map: Map<string, string>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  reads: string[];
  writes: string[];
  removes: string[];
};

function createMemoryStorage(): MemoryStorage {
  const map = new Map<string, string>();
  const reads: string[] = [];
  const writes: string[] = [];
  const removes: string[] = [];
  return {
    map,
    reads,
    writes,
    removes,
    async getItem(key) {
      reads.push(key);
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      writes.push(key);
      map.set(key, value);
    },
    async removeItem(key) {
      removes.push(key);
      map.delete(key);
    },
  };
}

const memoryStorage = createMemoryStorage();

mock.module('@react-native-async-storage/async-storage', {
  defaultExport: memoryStorage,
});

type FakeClient = {
  auth: {
    getSession: () => Promise<{
      data: { session: { user: SessionUser } | null };
      error: Error | null;
    }>;
    signOut: (opts?: { scope?: string }) => Promise<{ error: Error | null }>;
  };
  from: (table: string) => {
    select: (cols: string) => {
      eq: (
        col: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{ data: ProfileRow | null; error: Error | null }>;
      };
    };
    update: (patch: { display_name: string | null }) => {
      eq: (col: string, value: string) => Promise<{ error: Error | null }>;
    };
  };
  rpc: (fn: string) => Promise<{ error: Error | null }>;
  sessionUser: SessionUser | null;
  profiles: Map<string, ProfileRow>;
  profileReadError: Error | null;
  updateError: Error | null;
  rpcError: Error | null;
  signOutError: Error | null;
  lastSignOutScope: string | undefined;
  lastUpdate: { display_name: string | null; userId: string } | null;
  rpcCalls: string[];
};

function createFakeClient(): FakeClient {
  const client: FakeClient = {
    sessionUser: null,
    profiles: new Map(),
    profileReadError: null,
    updateError: null,
    rpcError: null,
    signOutError: null,
    lastSignOutScope: undefined,
    lastUpdate: null,
    rpcCalls: [],
    auth: {
      async getSession() {
        return {
          data: { session: client.sessionUser ? { user: client.sessionUser } : null },
          error: null,
        };
      },
      async signOut(opts) {
        client.lastSignOutScope = opts?.scope;
        if (client.signOutError) return { error: client.signOutError };
        client.sessionUser = null;
        return { error: null };
      },
    },
    from(table) {
      assert.equal(table, 'profiles');
      return {
        select(_cols: string) {
          return {
            eq(col: string, value: string) {
              assert.equal(col, 'id');
              return {
                async maybeSingle() {
                  if (client.profileReadError) {
                    return { data: null, error: client.profileReadError };
                  }
                  return { data: client.profiles.get(value) ?? null, error: null };
                },
              };
            },
          };
        },
        update(patch: { display_name: string | null }) {
          return {
            async eq(col: string, value: string) {
              assert.equal(col, 'id');
              if (client.updateError) return { error: client.updateError };
              client.lastUpdate = { display_name: patch.display_name, userId: value };
              const existing = client.profiles.get(value) ?? {
                display_name: null,
                plan: 'free',
                created_at: null,
              };
              client.profiles.set(value, { ...existing, display_name: patch.display_name });
              return { error: null };
            },
          };
        },
      };
    },
    async rpc(fn: string) {
      client.rpcCalls.push(fn);
      return { error: client.rpcError };
    },
  };
  return client;
}

function cacheKey(userId: string) {
  return `reckoner.account.${userId}`;
}

function enableWindow() {
  (globalThis as { window?: object }).window = {};
}

function disableWindow() {
  delete (globalThis as { window?: object }).window;
}

const user: SessionUser = {
  id: 'user_ada',
  email: 'ada@example.com',
  created_at: '2026-01-01T00:00:00.000Z',
};

let createSupabaseAccountAdapter: (client: SupabaseClient) => AccountPort;
let readCachedAccount: (userId: string) => Promise<Account | null>;
let writeCachedAccount: (account: Account) => Promise<void>;
let clearCachedAccount: (userId: string) => Promise<void>;

function asClient(client: FakeClient): SupabaseClient {
  return client as unknown as SupabaseClient;
}

before(async () => {
  ({ createSupabaseAccountAdapter } = await import('../src/adapters/supabase/account'));
  ({ readCachedAccount, writeCachedAccount, clearCachedAccount } = await import(
    '../src/adapters/local/account-cache'
  ));
});

afterEach(() => {
  memoryStorage.map.clear();
  memoryStorage.reads.length = 0;
  memoryStorage.writes.length = 0;
  memoryStorage.removes.length = 0;
  disableWindow();
});

describe('Supabase account adapter', () => {
  it('writes through to the cache on a successful profile read', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = user;
    client.profiles.set(user.id, {
      display_name: 'Ada',
      plan: 'paid',
      created_at: '2026-02-01T00:00:00.000Z',
    });
    const account = createSupabaseAccountAdapter(asClient(client));

    const loaded = await account.getAccount();

    assert.deepEqual(loaded, {
      id: user.id,
      email: 'ada@example.com',
      displayName: 'Ada',
      plan: 'paid',
      createdAt: '2026-02-01T00:00:00.000Z',
    });
    assert.deepEqual(await readCachedAccount(user.id), loaded);
    assert.ok(memoryStorage.writes.includes(cacheKey(user.id)));
  });

  it('coerces a non-paid profile plan to free through AccountPort', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = user;
    client.profiles.set(user.id, {
      display_name: null,
      plan: 'trial',
      created_at: null,
    });
    const account = createSupabaseAccountAdapter(asClient(client));

    const loaded = await account.getAccount();
    assert.equal(loaded?.plan, 'free');
    assert.equal((await readCachedAccount(user.id))?.plan, 'free');
  });

  it('falls back to the cached row when the profiles read fails', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = user;
    await writeCachedAccount({
      id: user.id,
      email: 'stale@example.com',
      displayName: 'Cached Ada',
      plan: 'paid',
      createdAt: '2026-01-15T00:00:00.000Z',
    });
    client.profileReadError = new Error('network down');
    const account = createSupabaseAccountAdapter(asClient(client));

    const loaded = await account.getAccount();

    assert.deepEqual(loaded, {
      id: user.id,
      email: 'ada@example.com',
      displayName: 'Cached Ada',
      plan: 'paid',
      createdAt: '2026-01-15T00:00:00.000Z',
    });
  });

  it('overrides the cached email with the live session email on fallback', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = { ...user, email: 'live@example.com' };
    await writeCachedAccount({
      id: user.id,
      email: 'cached@example.com',
      displayName: 'Ada',
      plan: 'free',
      createdAt: null,
    });
    client.profileReadError = new Error('offline');
    const account = createSupabaseAccountAdapter(asClient(client));

    const loaded = await account.getAccount();
    assert.equal(loaded?.email, 'live@example.com');
  });

  it('returns null without touching the cache when there is no session', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = null;
    memoryStorage.map.set(
      cacheKey(user.id),
      JSON.stringify({
        id: user.id,
        email: 'ada@example.com',
        displayName: 'Ada',
        plan: 'free',
        createdAt: null,
      }),
    );
    const account = createSupabaseAccountAdapter(asClient(client));

    assert.equal(await account.getAccount(), null);
    assert.deepEqual(memoryStorage.reads, []);
    assert.deepEqual(memoryStorage.writes, []);
    assert.deepEqual(memoryStorage.removes, []);
  });

  it('propagates the profiles error when there is no cached row', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = user;
    client.profileReadError = new Error('profiles unavailable');
    const account = createSupabaseAccountAdapter(asClient(client));

    await assert.rejects(() => account.getAccount(), /profiles unavailable/);
  });

  it('updateDisplayName normalizes through normalizeDisplayName', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = user;
    client.profiles.set(user.id, {
      display_name: null,
      plan: 'free',
      created_at: null,
    });
    const account = createSupabaseAccountAdapter(asClient(client));

    const saved = await account.updateDisplayName('  Ada Lovelace  ');
    assert.equal(client.lastUpdate?.display_name, 'Ada Lovelace');
    assert.equal(saved.displayName, 'Ada Lovelace');

    const cleared = await account.updateDisplayName('   ');
    assert.equal(client.lastUpdate?.display_name, null);
    assert.equal(cleared.displayName, null);

    await assert.rejects(
      () => account.updateDisplayName('a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1)),
      /80 characters or fewer/,
    );
  });

  it('updateDisplayName rejects when signed out', async () => {
    const client = createFakeClient();
    client.sessionUser = null;
    const account = createSupabaseAccountAdapter(asClient(client));

    await assert.rejects(() => account.updateDisplayName('Ada'), /Sign in to update this account/);
  });

  it('deleteAccount clears the cached row before the RPC and signs out locally', async () => {
    enableWindow();
    const client = createFakeClient();
    client.sessionUser = user;
    await writeCachedAccount({
      id: user.id,
      email: 'ada@example.com',
      displayName: 'Ada',
      plan: 'free',
      createdAt: null,
    });
    assert.ok(await readCachedAccount(user.id));

    const account = createSupabaseAccountAdapter(asClient(client));
    let cacheDuringRpc: Account | null = null;
    const originalRpc = client.rpc.bind(client);
    client.rpc = async (fn: string) => {
      cacheDuringRpc = await readCachedAccount(user.id);
      return originalRpc(fn);
    };

    await account.deleteAccount();

    assert.equal(cacheDuringRpc, null);
    assert.deepEqual(client.rpcCalls, ['delete_own_account']);
    assert.equal(client.lastSignOutScope, 'local');
    assert.equal(client.sessionUser, null);
    assert.equal(await readCachedAccount(user.id), null);
    assert.ok(memoryStorage.removes.includes(cacheKey(user.id)));
  });
});

describe('account-cache', () => {
  it('asPlan coerces anything that is not paid to free', async () => {
    enableWindow();
    await writeCachedAccount({
      id: 'u1',
      email: null,
      displayName: null,
      plan: 'paid',
      createdAt: null,
    });
    memoryStorage.map.set(
      cacheKey('u2'),
      JSON.stringify({ id: 'u2', email: null, displayName: null, plan: 'pro', createdAt: null }),
    );
    memoryStorage.map.set(
      cacheKey('u3'),
      JSON.stringify({ id: 'u3', email: null, displayName: null, plan: null, createdAt: null }),
    );

    assert.equal((await readCachedAccount('u1'))?.plan, 'paid');
    assert.equal((await readCachedAccount('u2'))?.plan, 'free');
    assert.equal((await readCachedAccount('u3'))?.plan, 'free');
  });

  it('asAccount rejects a row without a string id', async () => {
    enableWindow();
    memoryStorage.map.set(
      cacheKey('bad'),
      JSON.stringify({ id: 123, email: 'x@y.z', displayName: null, plan: 'free', createdAt: null }),
    );
    memoryStorage.map.set(
      cacheKey('missing'),
      JSON.stringify({ email: 'x@y.z', displayName: null, plan: 'free', createdAt: null }),
    );

    assert.equal(await readCachedAccount('bad'), null);
    assert.equal(await readCachedAccount('missing'), null);
  });

  it('malformed JSON reads as null rather than throwing', async () => {
    enableWindow();
    memoryStorage.map.set(cacheKey('broken'), '{not-json');
    assert.equal(await readCachedAccount('broken'), null);
  });

  it('canStore is false outside a window so Node paths no-op safely', async () => {
    disableWindow();
    await writeCachedAccount({
      id: user.id,
      email: 'ada@example.com',
      displayName: 'Ada',
      plan: 'free',
      createdAt: null,
    });
    assert.equal(memoryStorage.map.size, 0);
    assert.deepEqual(memoryStorage.writes, []);

    memoryStorage.map.set(
      cacheKey(user.id),
      JSON.stringify({
        id: user.id,
        email: 'ada@example.com',
        displayName: 'Ada',
        plan: 'free',
        createdAt: null,
      }),
    );
    assert.equal(await readCachedAccount(user.id), null);
    assert.deepEqual(memoryStorage.reads, []);

    await clearCachedAccount(user.id);
    assert.equal(memoryStorage.map.has(cacheKey(user.id)), true);
    assert.deepEqual(memoryStorage.removes, []);
  });
});

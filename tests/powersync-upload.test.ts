import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import type { CommonPowerSyncDatabase } from '@powersync/common';
import { CrudBatch, UpdateType } from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';

import { createSupabasePowerSyncConnector } from '../src/adapters/powersync/connector';
import { occurrencePath } from '../src/domain/run';
import { createPowerSyncLibraryForTests } from './helpers/powersync-test-db';

type UpsertCall = { kind: 'upsert'; table: string; record: Record<string, unknown> };
type UpdateCall = {
  kind: 'update';
  table: string;
  data: Record<string, unknown>;
  eq: [string, unknown];
};
type DeleteCall = { kind: 'delete'; table: string; eq: [string, unknown] };
type RecordedCall = UpsertCall | UpdateCall | DeleteCall;

type FakeAuth = {
  session: { access_token: string } | null;
  error: Error | null;
};

type VendorError = { message: string; code?: string };

type FakeSupabase = SupabaseClient & {
  calls: RecordedCall[];
  authState: FakeAuth;
  failNext: VendorError | null;
  fromTouched: boolean;
};

function createFakeSupabase(): FakeSupabase {
  const calls: RecordedCall[] = [];
  const authState: FakeAuth = { session: null, error: null };
  let failNext: VendorError | null = null;
  let fromTouched = false;

  const client = {
    calls,
    authState,
    get failNext() {
      return failNext;
    },
    set failNext(error: VendorError | null) {
      failNext = error;
    },
    get fromTouched() {
      return fromTouched;
    },
    auth: {
      async getSession() {
        if (authState.error) {
          return { data: { session: null }, error: authState.error };
        }
        return {
          data: {
            session: authState.session
              ? { access_token: authState.session.access_token }
              : null,
          },
          error: null,
        };
      },
    },
    from(table: string) {
      fromTouched = true;
      return {
        async upsert(record: Record<string, unknown>) {
          calls.push({ kind: 'upsert', table, record });
          if (failNext) {
            const error = failNext;
            failNext = null;
            return { error };
          }
          return { error: null };
        },
        update(data: Record<string, unknown>) {
          return {
            async eq(column: string, value: unknown) {
              calls.push({ kind: 'update', table, data, eq: [column, value] });
              if (failNext) {
                const error = failNext;
                failNext = null;
                return { error };
              }
              return { error: null };
            },
          };
        },
        delete() {
          return {
            async eq(column: string, value: unknown) {
              calls.push({ kind: 'delete', table, eq: [column, value] });
              if (failNext) {
                const error = failNext;
                failNext = null;
                return { error };
              }
              return { error: null };
            },
          };
        },
      };
    },
  };

  return client as unknown as FakeSupabase;
}

function crudOp(partial: {
  table: string;
  op: UpdateType;
  id: string;
  opData?: Record<string, unknown> | null;
}) {
  const entry: {
    clientId: number;
    table: string;
    op: UpdateType;
    id: string;
    opData?: Record<string, unknown> | null;
  } = {
    clientId: 1,
    table: partial.table,
    op: partial.op,
    id: partial.id,
  };
  if ('opData' in partial) {
    entry.opData = partial.opData;
  } else {
    entry.opData = { title: 'x' };
  }
  return entry;
}

function createDbWithBatch(options: {
  ops: ReturnType<typeof crudOp>[];
  onComplete?: () => void;
}): {
  db: CommonPowerSyncDatabase;
  completeCalled: () => boolean;
} {
  let completeCalled = false;
  const batch = new CrudBatch(options.ops as never, false, async () => {
    completeCalled = true;
    options.onComplete?.();
  });
  const db = {
    async getCrudBatch() {
      return batch;
    },
  } as unknown as CommonPowerSyncDatabase;
  return {
    db,
    completeCalled: () => completeCalled,
  };
}

const openLibs: Array<{ close: () => Promise<void> }> = [];

after(async () => {
  await Promise.all(openLibs.splice(0).map((lib) => lib.close()));
});

describe('PowerSync connector fetchCredentials', () => {
  it('returns the session access token with the configured endpoint', async () => {
    const supabase = createFakeSupabase();
    supabase.authState.session = { access_token: 'jwt-access-token' };
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });

    const credentials = await connector.fetchCredentials();

    assert.deepEqual(credentials, {
      endpoint: 'https://powersync.example.test',
      token: 'jwt-access-token',
    });
  });

  it('throws a sign-in message when there is no token', async () => {
    const supabase = createFakeSupabase();
    supabase.authState.session = null;
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });

    await assert.rejects(
      () => connector.fetchCredentials(),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /sign in/i);
        return true;
      },
    );
  });
});

describe('PowerSync connector uploadData', () => {
  it('maps UpdateType.PUT to upsert with op.id merged into opData', async () => {
    const supabase = createFakeSupabase();
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });
    const { db, completeCalled } = createDbWithBatch({
      ops: [
        crudOp({
          table: 'processes',
          op: UpdateType.PUT,
          id: 'proc-1',
          opData: { title: 'Pack', owner_id: 'u1' },
        }),
      ],
    });

    await connector.uploadData(db);

    assert.deepEqual(supabase.calls, [
      {
        kind: 'upsert',
        table: 'processes',
        record: { title: 'Pack', owner_id: 'u1', id: 'proc-1' },
      },
    ]);
    assert.equal(completeCalled(), true);
  });

  it('maps UpdateType.PATCH to update filtered by id and tolerates null opData', async () => {
    const supabase = createFakeSupabase();
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });
    const { db, completeCalled } = createDbWithBatch({
      ops: [
        crudOp({
          table: 'processes',
          op: UpdateType.PATCH,
          id: 'proc-2',
          opData: null,
        }),
      ],
    });

    await connector.uploadData(db);

    assert.deepEqual(supabase.calls, [
      {
        kind: 'update',
        table: 'processes',
        data: {},
        eq: ['id', 'proc-2'],
      },
    ]);
    assert.equal(completeCalled(), true);
  });

  it('maps UpdateType.DELETE to delete filtered by id', async () => {
    const supabase = createFakeSupabase();
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });
    const { db, completeCalled } = createDbWithBatch({
      ops: [
        crudOp({
          table: 'run_checks',
          op: UpdateType.DELETE,
          id: 'check-1',
          opData: undefined,
        }),
      ],
    });

    await connector.uploadData(db);

    assert.deepEqual(supabase.calls, [
      {
        kind: 'delete',
        table: 'run_checks',
        eq: ['id', 'check-1'],
      },
    ]);
    assert.equal(completeCalled(), true);
  });

  it('throws when the table is outside UPLOAD_TABLES', async () => {
    const supabase = createFakeSupabase();
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });
    const { db, completeCalled } = createDbWithBatch({
      ops: [
        crudOp({
          table: 'ps_buckets',
          op: UpdateType.PUT,
          id: 'x',
          opData: { a: 1 },
        }),
      ],
    });

    await assert.rejects(
      () => connector.uploadData(db),
      /Unsupported PowerSync upload table: ps_buckets/,
    );
    assert.equal(supabase.calls.length, 0);
    assert.equal(completeCalled(), false);
  });

  it('propagates a vendor error and does not call batch.complete()', async () => {
    const supabase = createFakeSupabase();
    supabase.failNext = { message: 'rls denied', code: '42501' };
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });
    const { db, completeCalled } = createDbWithBatch({
      ops: [
        crudOp({
          table: 'processes',
          op: UpdateType.PUT,
          id: 'proc-err',
          opData: { title: 'Nope' },
        }),
      ],
    });

    await assert.rejects(() => connector.uploadData(db), (error: unknown) => {
      assert.equal((error as { message?: string }).message, 'rls denied');
      return true;
    });
    assert.equal(completeCalled(), false);
  });

  it('returns without touching the client when the batch is empty', async () => {
    const supabase = createFakeSupabase();
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });
    const db = {
      async getCrudBatch() {
        return null;
      },
    } as unknown as CommonPowerSyncDatabase;

    await connector.uploadData(db);

    assert.equal(supabase.fromTouched, false);
    assert.equal(supabase.calls.length, 0);
  });
});

describe('local repository writes enqueue PowerSync CRUD uploads', () => {
  it('drives uploadData with ProcessRepository and RunRepository writes', async () => {
    const lib = await createPowerSyncLibraryForTests();
    openLibs.push(lib);

    const processRow = await lib.processes.createProcess({
      ownerId: 'user_1',
      title: 'Pack-out',
    });
    const step = await lib.processes.createStep({
      processId: processRow.id,
      body: 'Charge batteries',
    });
    await lib.processes.updateProcess(processRow.id, { title: 'Pack-out revised' });
    const run = await lib.runs.openRun(processRow.id);
    const checkPath = occurrencePath([step.id]);
    const check = await lib.runs.check(run.id, step.id, checkPath);
    await lib.runs.uncheck(run.id, checkPath);

    const supabase = createFakeSupabase();
    const connector = createSupabasePowerSyncConnector({
      supabase,
      powerSyncUrl: 'https://powersync.example.test',
    });

    await connector.uploadData(lib.db);

    const byTable = (table: string) => supabase.calls.filter((call) => call.table === table);

    const processPuts = byTable('processes').filter((c) => c.kind === 'upsert');
    assert.equal(processPuts.length, 1);
    assert.equal(processPuts[0]?.kind, 'upsert');
    if (processPuts[0]?.kind === 'upsert') {
      assert.equal(processPuts[0].record.id, processRow.id);
      assert.equal(processPuts[0].record.title, 'Pack-out');
      assert.equal(processPuts[0].record.owner_id, 'user_1');
    }

    const processPatches = byTable('processes').filter((c) => c.kind === 'update');
    assert.equal(processPatches.length, 1);
    assert.equal(processPatches[0]?.kind, 'update');
    if (processPatches[0]?.kind === 'update') {
      assert.deepEqual(processPatches[0].eq, ['id', processRow.id]);
      assert.equal(processPatches[0].data.title, 'Pack-out revised');
    }

    const stepPuts = byTable('steps').filter((c) => c.kind === 'upsert');
    assert.equal(stepPuts.length, 1);
    assert.equal(stepPuts[0]?.kind, 'upsert');
    if (stepPuts[0]?.kind === 'upsert') {
      assert.equal(stepPuts[0].record.id, step.id);
      assert.equal(stepPuts[0].record.process_id, processRow.id);
      assert.equal(stepPuts[0].record.body, 'Charge batteries');
    }

    const runPuts = byTable('runs').filter((c) => c.kind === 'upsert');
    assert.equal(runPuts.length, 1);
    assert.equal(runPuts[0]?.kind, 'upsert');
    if (runPuts[0]?.kind === 'upsert') {
      assert.equal(runPuts[0].record.id, run.id);
      assert.equal(runPuts[0].record.process_id, processRow.id);
      assert.equal(runPuts[0].record.status, 'in_progress');
    }

    const checkPuts = byTable('run_checks').filter((c) => c.kind === 'upsert');
    assert.equal(checkPuts.length, 1);
    assert.equal(checkPuts[0]?.kind, 'upsert');
    if (checkPuts[0]?.kind === 'upsert') {
      assert.equal(checkPuts[0].record.id, check.id);
      assert.equal(checkPuts[0].record.run_id, run.id);
      assert.equal(checkPuts[0].record.step_id, step.id);
      assert.equal(checkPuts[0].record.occurrence_path, checkPath);
    }

    const checkDeletes = byTable('run_checks').filter((c) => c.kind === 'delete');
    assert.equal(checkDeletes.length, 1);
    assert.deepEqual(checkDeletes[0], {
      kind: 'delete',
      table: 'run_checks',
      eq: ['id', check.id],
    });

    // Queue drained after a successful upload.
    const leftover = await lib.db.getCrudBatch();
    assert.equal(leftover, null);
  });
});

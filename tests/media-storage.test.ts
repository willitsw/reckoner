import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryLibrary } from '../src/adapters/memory/process-repository';
import {
  MEDIA_BUCKET,
  createSupabaseMediaRepository,
  readLocalMediaFile,
  type MediaAssetsStore,
  type MediaStorageClient,
} from '../src/adapters/supabase/media-repository';
import type { MediaAsset, MediaId, ProcessId, StepId } from '../src/domain/types';

const owner = 'user_1';

type FakeStorage = MediaStorageClient & {
  objects: Map<string, { body: Uint8Array; contentType?: string | null }>;
  failNextUpload: Error | null;
};

function createFakeStorage(): FakeStorage {
  const objects = new Map<string, { body: Uint8Array; contentType?: string | null }>();
  let failNextUpload: Error | null = null;

  return {
    objects,
    get failNextUpload() {
      return failNextUpload;
    },
    set failNextUpload(error: Error | null) {
      failNextUpload = error;
    },
    async upload({ bucket, path, body, contentType }) {
      assert.equal(bucket, MEDIA_BUCKET);
      if (failNextUpload) {
        const error = failNextUpload;
        failNextUpload = null;
        throw error;
      }
      objects.set(path, { body, contentType: contentType ?? null });
    },
  };
}

function createFakeMediaAssetsStore(): MediaAssetsStore & { rows: Map<MediaId, MediaAsset> } {
  const rows = new Map<MediaId, MediaAsset>();

  return {
    rows,
    async insert(asset) {
      if (rows.has(asset.id)) throw new Error(`Media already exists: ${asset.id}`);
      rows.set(asset.id, asset);
      return asset;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async listForProcess(processId: ProcessId) {
      return [...rows.values()].filter(
        (asset) => asset.processId === processId && asset.deletedAt === null,
      );
    },
    async listForStep(processId: ProcessId, stepId: StepId | null) {
      return [...rows.values()].filter(
        (asset) =>
          asset.processId === processId &&
          asset.stepId === stepId &&
          asset.deletedAt === null,
      );
    },
    async update(id, patch) {
      const existing = rows.get(id);
      if (!existing) throw new Error(`Media not found: ${id}`);
      const updated = { ...existing, ...patch };
      rows.set(id, updated);
      return updated;
    },
  };
}

describe('Supabase Storage media adapter', () => {
  it('uploads to {owner_id}/{id} then inserts the media row', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    const mediaId = '11111111-1111-4111-8111-111111111111';
    const localBytes = new TextEncoder().encode('fake-jpeg');

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async (localPath) => {
        assert.equal(localPath, 'file:///local/cover.jpg');
        return { body: localBytes, contentType: 'image/jpeg' };
      },
      createId: () => mediaId,
      now: () => '2026-10-02T12:00:00.000Z',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Pack kit' });
    const asset = await media.attachImage({
      processId: process.id,
      storagePath: 'file:///local/cover.jpg',
      caption: 'Kit overview',
      isCover: true,
      byteSize: localBytes.byteLength,
    });

    const expectedPath = `${owner}/${mediaId}`;
    assert.equal(asset.id, mediaId);
    assert.equal(asset.storagePath, expectedPath);
    assert.equal(asset.ownerId, owner);
    assert.equal(asset.kind, 'image');
    assert.equal(asset.isCover, true);
    assert.equal(asset.contentType, 'image/jpeg');

    const uploaded = storage.objects.get(expectedPath);
    assert.ok(uploaded);
    assert.deepEqual(uploaded.body, localBytes);
    assert.equal(uploaded.contentType, 'image/jpeg');
    assert.equal(rows.rows.size, 1);
    assert.equal(rows.rows.get(mediaId)?.storagePath, expectedPath);
  });

  it('leaves no media row when storage upload fails', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    storage.failNextUpload = new Error('storage unavailable');

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('x'),
        contentType: 'image/png',
      }),
      createId: () => '22222222-2222-4222-8222-222222222222',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Glaze' });
    await assert.rejects(
      () =>
        media.attachImage({
          processId: process.id,
          storagePath: 'file:///local/fail.png',
        }),
      /storage unavailable/,
    );

    assert.equal(storage.objects.size, 0);
    assert.equal(rows.rows.size, 0);
    assert.deepEqual(await media.listForProcess(process.id), []);
  });

  it('soft-deletes the row without removing the storage object', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    const mediaId = '33333333-3333-4333-8333-333333333333';

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('img'),
        contentType: 'image/jpeg',
      }),
      createId: () => mediaId,
      now: () => '2026-10-02T15:00:00.000Z',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Soft delete' });
    await media.attachImage({
      processId: process.id,
      storagePath: 'file:///local/keep.jpg',
    });

    const objectPath = `${owner}/${mediaId}`;
    assert.ok(storage.objects.has(objectPath));

    await media.softDelete(mediaId);

    assert.ok(storage.objects.has(objectPath), 'storage object remains until a later purge');
    assert.equal(rows.rows.get(mediaId)?.deletedAt, '2026-10-02T15:00:00.000Z');
    assert.deepEqual(await media.listForProcess(process.id), []);
  });

  it('attachAudio uploads to {owner_id}/{id} then inserts kind audio with isCover false', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    const mediaId = '44444444-4444-4444-8444-444444444444';
    const localBytes = new TextEncoder().encode('fake-m4a');

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async (localPath) => {
        assert.equal(localPath, 'file:///local/note.m4a');
        return { body: localBytes, contentType: 'audio/mp4' };
      },
      createId: () => mediaId,
      now: () => '2026-10-02T16:00:00.000Z',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Voice' });
    const asset = await media.attachAudio({
      processId: process.id,
      storagePath: 'file:///local/note.m4a',
      caption: 'Overview',
      byteSize: localBytes.byteLength,
    });

    const expectedPath = `${owner}/${mediaId}`;
    assert.equal(asset.id, mediaId);
    assert.equal(asset.storagePath, expectedPath);
    assert.equal(asset.ownerId, owner);
    assert.equal(asset.kind, 'audio');
    assert.equal(asset.isCover, false);
    assert.equal(asset.contentType, 'audio/mp4');
    assert.equal(asset.caption, 'Overview');

    const uploaded = storage.objects.get(expectedPath);
    assert.ok(uploaded);
    assert.deepEqual(uploaded.body, localBytes);
    assert.equal(uploaded.contentType, 'audio/mp4');
    assert.equal(rows.rows.size, 1);
    assert.equal(rows.rows.get(mediaId)?.kind, 'audio');
    assert.equal(rows.rows.get(mediaId)?.isCover, false);
  });

  it('attachAudio rejects isCover:true', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('x'),
        contentType: 'audio/mp4',
      }),
      createId: () => '55555555-5555-4555-8555-555555555555',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'No cover audio' });
    await assert.rejects(
      () =>
        media.attachAudio({
          processId: process.id,
          storagePath: 'file:///local/no-cover.m4a',
          // @ts-expect-error audio attach must not accept isCover
          isCover: true,
        }),
      /Only an image can be cover/,
    );

    assert.equal(storage.objects.size, 0);
    assert.equal(rows.rows.size, 0);
  });

  it('attachAudio rejects unknown or soft-deleted process, unknown step, and foreign step', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('x'),
        contentType: 'audio/mp4',
      }),
      createId: () => '66666666-6666-4666-8666-666666666666',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Guards' });
    const other = await processes.createProcess({ ownerId: owner, title: 'Other' });
    const foreignStep = await processes.createStep({ processId: other.id, body: 'Wrong parent' });

    await assert.rejects(
      () =>
        media.attachAudio({
          processId: 'missing_process',
          storagePath: 'file:///local/x.m4a',
        }),
      /Process not found/,
    );

    await processes.deleteProcess(process.id);
    await assert.rejects(
      () =>
        media.attachAudio({
          processId: process.id,
          storagePath: 'file:///local/x.m4a',
        }),
      /deleted process/i,
    );

    await assert.rejects(
      () =>
        media.attachAudio({
          processId: other.id,
          stepId: 'missing_step',
          storagePath: 'file:///local/x.m4a',
        }),
      /Step not found/,
    );

    const live = await processes.createProcess({ ownerId: owner, title: 'Live' });
    await assert.rejects(
      () =>
        media.attachAudio({
          processId: live.id,
          stepId: foreignStep.id,
          storagePath: 'file:///local/x.m4a',
        }),
      /Step not found|does not belong/,
    );

    assert.equal(storage.objects.size, 0);
    assert.equal(rows.rows.size, 0);
  });

  it('leaves no media row when attachAudio storage upload fails', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    storage.failNextUpload = new Error('storage unavailable');

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('x'),
        contentType: 'audio/mp4',
      }),
      createId: () => '77777777-7777-4777-8777-777777777777',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Audio fail' });
    await assert.rejects(
      () =>
        media.attachAudio({
          processId: process.id,
          storagePath: 'file:///local/fail.m4a',
        }),
      /storage unavailable/,
    );

    assert.equal(storage.objects.size, 0);
    assert.equal(rows.rows.size, 0);
    assert.deepEqual(await media.listForProcess(process.id), []);
  });

  it('updateMedia refuses soft-deleted media', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    const mediaId = '88888888-8888-4888-8888-888888888888';

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('img'),
        contentType: 'image/jpeg',
      }),
      createId: () => mediaId,
      now: () => '2026-10-02T17:00:00.000Z',
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Update deleted' });
    await media.attachImage({
      processId: process.id,
      storagePath: 'file:///local/gone.jpg',
    });
    await media.softDelete(mediaId);

    await assert.rejects(
      () => media.updateMedia(mediaId, { caption: 'Nope' }),
      /Deleted media cannot be updated/,
    );
  });

  it('updateMedia refuses isCover:true on non-image', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    const mediaId = '99999999-9999-4999-8999-999999999999';

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('audio'),
        contentType: 'audio/mp4',
      }),
      createId: () => mediaId,
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Audio cover guard' });
    await media.attachAudio({
      processId: process.id,
      storagePath: 'file:///local/voice.m4a',
    });

    await assert.rejects(
      () => media.updateMedia(mediaId, { isCover: true }),
      /Only an image can be cover/,
    );
    assert.equal(rows.rows.get(mediaId)?.isCover, false);
  });

  it('nextPosition places a new sibling after the highest rank on the online path', async () => {
    const { processes } = createMemoryLibrary();
    const storage = createFakeStorage();
    const rows = createFakeMediaAssetsStore();
    let n = 0;
    const ids = [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    ];

    const media = createSupabaseMediaRepository({
      storage,
      rows,
      processes,
      readLocalFile: async () => ({
        body: new TextEncoder().encode('x'),
        contentType: 'image/jpeg',
      }),
      createId: () => ids[n++]!,
    });

    const process = await processes.createProcess({ ownerId: owner, title: 'Order' });
    const first = await media.attachImage({
      processId: process.id,
      storagePath: 'file:///local/a.jpg',
    });
    const second = await media.attachImage({
      processId: process.id,
      storagePath: 'file:///local/b.jpg',
    });
    const third = await media.attachAudio({
      processId: process.id,
      storagePath: 'file:///local/c.m4a',
    });

    assert.ok(first.position < second.position);
    assert.ok(second.position < third.position);

    const listed = await media.listForStep(process.id, null);
    assert.deepEqual(
      listed.map((asset) => asset.id),
      [first.id, second.id, third.id],
    );
  });

  it('readLocalMediaFile surfaces error message on non-ok response', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      ({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      }) as Response) as typeof fetch;

    try {
      await assert.rejects(
        () => readLocalMediaFile('file:///local/missing.jpg'),
        /Could not read the captured image/,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

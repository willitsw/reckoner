import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createLocalPendingTemplateImportStore } from '../src/adapters/local/pending-template-import';

describe('local pending template import store', () => {
  it('persists opaque template_id + allowlisted category only', async () => {
    const map = new Map<string, string>();
    const store = createLocalPendingTemplateImportStore({
      storage: {
        async getItem(key) {
          return map.get(key) ?? null;
        },
        async setItem(key, value) {
          map.set(key, value);
        },
        async removeItem(key) {
          map.delete(key);
        },
      },
    });

    await store.save({
      templateId: 'tmpl_opaque_9',
      category: '3d_printing',
      savedAt: '2026-12-04T22:20:00.000Z',
    });

    const loaded = await store.load();
    assert.deepEqual(loaded, {
      templateId: 'tmpl_opaque_9',
      category: '3d_printing',
      savedAt: '2026-12-04T22:20:00.000Z',
    });

    const raw = [...map.values()].join('');
    assert.equal(raw.includes('tmpl_opaque_9'), true);
    assert.equal(raw.includes('Camera'), false);
    assert.equal(raw.includes('http'), false);

    await store.clear();
    assert.equal(await store.load(), null);
  });

  it('rejects corrupt storage and free-text category pollution', async () => {
    const map = new Map<string, string>();
    const store = createLocalPendingTemplateImportStore({
      storage: {
        async getItem(key) {
          return map.get(key) ?? null;
        },
        async setItem(key, value) {
          map.set(key, value);
        },
        async removeItem(key) {
          map.delete(key);
        },
      },
    });

    map.set('reckoner.pending-template-import', '{not-json');
    assert.equal(await store.load(), null);

    map.set(
      'reckoner.pending-template-import',
      JSON.stringify({
        templateId: 'tmpl_1',
        savedAt: '2026-12-04T22:20:00.000Z',
        category: 'not-a-real-hobby',
      }),
    );
    const loaded = await store.load();
    assert.equal(loaded?.templateId, 'tmpl_1');
    assert.equal(loaded?.category, undefined);
  });
});

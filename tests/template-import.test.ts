import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryAnalyticsAdapter } from '../src/adapters/memory/analytics';
import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { createMemorySharedTemplateAdapter } from '../src/adapters/memory/shared-template';
import {
  createMemoryPendingTemplateImportStore,
  importPublicTemplate,
  resumePendingTemplateImport,
  type PendingTemplateImportStore,
} from '../src/modules/shared-template/import-public-template';

async function seedPublishedTemplate() {
  const processes = createMemoryProcessRepository();
  const sharedTemplate = createMemorySharedTemplateAdapter({ processes });
  const authorId = 'user_author';
  const pack = await processes.createProcess({
    ownerId: authorId,
    title: 'Camera bag pack-out',
    notes: 'Weekend shoot kit',
  });
  const body = await processes.createProcess({
    ownerId: authorId,
    title: 'Camera body check',
    notes: 'Nested readiness',
  });
  await processes.createStep({
    processId: body.id,
    body: 'Insert charged battery',
    kind: 'action',
  });
  await processes.createStep({
    processId: pack.id,
    body: 'Camera body check',
    kind: 'action',
    childProcessId: body.id,
  });

  const published = await sharedTemplate.publishFromProcess(pack.id, {
    category: 'photography',
    slug: 'camera-bag-pack-out',
    attributionName: 'Alex Photographer',
    publisherUserId: authorId,
  });

  return { processes, sharedTemplate, published };
}

describe('importPublicTemplate', () => {
  it('imports via SharedTemplatePort and emits template_imported + process_created once', async () => {
    const { processes, sharedTemplate, published } = await seedPublishedTemplate();
    const analytics = createMemoryAnalyticsAdapter();
    const importerId = 'user_importer';

    const result = await importPublicTemplate({
      sharedTemplate,
      analytics,
      processes,
      templateId: published.id,
      ownerId: importerId,
      now: () => new Date('2026-12-04T22:00:00.000Z'),
    });

    assert.ok(result.rootProcessId);
    assert.equal(result.processIds.length, 2);
    assert.equal(result.processIds[0], result.rootProcessId);

    const library = await processes.listProcesses(importerId);
    assert.equal(library.length, 2);
    assert.ok(library.every((process) => process.ownerId === importerId));

    const root = await processes.getProcess(result.rootProcessId);
    assert.ok(root);
    assert.equal(root.title, 'Camera bag pack-out');
    const renamed = await processes.updateProcess(root.id, {
      title: 'My imported pack-out',
      notes: 'Editable after import',
    });
    assert.equal(renamed.title, 'My imported pack-out');

    const importedEvents = analytics.events.filter((event) => event.name === 'template_imported');
    assert.equal(importedEvents.length, 1);
    const imported = importedEvents[0]!;
    assert.equal(imported.properties.event_version, 1);
    assert.equal(imported.properties.surface, 'app');
    assert.equal(imported.properties.user_id, importerId);
    assert.equal(imported.properties.anonymous_id, null);
    assert.equal(imported.properties.template_id, published.id);
    assert.equal(imported.properties.template_category, 'photography');
    assert.equal(imported.properties.has_nested_include, true);
    assert.equal(imported.properties.resulting_process_id, result.rootProcessId);
    assert.equal(imported.properties.occurred_at, '2026-12-04T22:00:00.000Z');

    const created = analytics.events.filter((event) => event.name === 'process_created');
    assert.equal(created.length, 2);
    assert.equal(created[0]?.properties.process_id, result.processIds[0]);
    assert.equal(created[0]?.properties.source, 'template_import');
    assert.equal(created[0]?.properties.is_first_process, true);
    assert.equal(created[1]?.properties.process_id, result.processIds[1]);
    assert.equal(created[1]?.properties.source, 'template_import');
    assert.equal(created[1]?.properties.is_first_process, false);

    const propsJson = JSON.stringify(analytics.events.map((event) => event.properties));
    assert.equal(propsJson.includes('Camera bag'), false);
    assert.equal(propsJson.includes('Weekend shoot'), false);
    assert.equal(propsJson.includes('Insert charged'), false);
    assert.equal(propsJson.includes('Alex Photographer'), false);
    assert.equal(propsJson.includes('My imported'), false);
  });

  it('does not double-fire analytics when the same successful import is recorded twice via ledger', async () => {
    const { processes, sharedTemplate, published } = await seedPublishedTemplate();
    const analytics = createMemoryAnalyticsAdapter();
    const importLedger = new Set<string>();
    const importerId = 'user_importer';

    const first = await importPublicTemplate({
      sharedTemplate,
      analytics,
      processes,
      templateId: published.id,
      ownerId: importerId,
      importLedger,
    });
    assert.equal(first.tracked, true);

    const second = await importPublicTemplate({
      sharedTemplate,
      analytics,
      processes,
      templateId: published.id,
      ownerId: importerId,
      importLedger,
      // Simulate a remount that already holds the resulting id from the first action.
      existingResult: first,
    });
    assert.equal(second.tracked, false);
    assert.equal(second.rootProcessId, first.rootProcessId);

    assert.equal(analytics.events.filter((event) => event.name === 'template_imported').length, 1);
    assert.equal(analytics.events.filter((event) => event.name === 'process_created').length, 2);

    // Without existingResult, a deliberate second import still creates a new copy.
    const third = await importPublicTemplate({
      sharedTemplate,
      analytics,
      processes,
      templateId: published.id,
      ownerId: importerId,
      importLedger,
    });
    assert.equal(third.tracked, true);
    assert.notEqual(third.rootProcessId, first.rootProcessId);
    assert.equal(analytics.events.filter((event) => event.name === 'template_imported').length, 2);
  });
});

describe('pending template import handoff', () => {
  it('stores only opaque template_id and resumes import after auth', async () => {
    const { processes, sharedTemplate, published } = await seedPublishedTemplate();
    const analytics = createMemoryAnalyticsAdapter();
    const pending: PendingTemplateImportStore = createMemoryPendingTemplateImportStore();
    const importLedger = new Set<string>();
    const importerId = 'user_importer';

    await pending.save({ templateId: published.id, savedAt: '2026-12-04T22:05:00.000Z' });
    const stored = await pending.load();
    assert.deepEqual(stored, {
      templateId: published.id,
      savedAt: '2026-12-04T22:05:00.000Z',
    });
    assert.equal(JSON.stringify(stored).includes('Camera'), false);

    const resumed = await resumePendingTemplateImport({
      pending,
      sharedTemplate,
      analytics,
      processes,
      ownerId: importerId,
      importLedger,
      now: () => new Date('2026-12-04T22:06:00.000Z'),
    });

    assert.ok(resumed);
    assert.equal(resumed.tracked, true);
    assert.equal(await pending.load(), null);
    assert.equal(analytics.events.filter((event) => event.name === 'template_imported').length, 1);

    // Remount / second resume after clear must not import again.
    const again = await resumePendingTemplateImport({
      pending,
      sharedTemplate,
      analytics,
      processes,
      ownerId: importerId,
      importLedger,
    });
    assert.equal(again, null);
    assert.equal(analytics.events.filter((event) => event.name === 'template_imported').length, 1);
  });

  it('skips resume when nothing is pending', async () => {
    const { processes, sharedTemplate } = await seedPublishedTemplate();
    const analytics = createMemoryAnalyticsAdapter();
    const pending = createMemoryPendingTemplateImportStore();

    const resumed = await resumePendingTemplateImport({
      pending,
      sharedTemplate,
      analytics,
      processes,
      ownerId: 'user_importer',
    });
    assert.equal(resumed, null);
    assert.equal(analytics.events.length, 0);
  });
});

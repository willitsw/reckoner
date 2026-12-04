import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { createMemorySharedTemplateAdapter } from '../src/adapters/memory/shared-template';
import {
  OFFICIAL_PUBLIC_TEMPLATES,
  OFFICIAL_RECKONER_ATTRIBUTION,
  officialTemplatePublicPath,
  seedOfficialSharedTemplates,
} from '../src/dev/official-shared-templates';
import { templateCategoryToPathSegment } from '../src/modules/shared-template/parse-category';

describe('official public launch templates', () => {
  it('publishes photography, cycling, and 3d_printing with stable category+slug URLs', async () => {
    const processes = createMemoryProcessRepository();
    const sharedTemplate = createMemorySharedTemplateAdapter({ processes });

    const first = seedOfficialSharedTemplates(sharedTemplate);
    assert.equal(first.length, OFFICIAL_PUBLIC_TEMPLATES.length);

    const expected = [
      { category: 'photography', slug: 'camera-bag-pack-out', title: 'Camera bag pack-out' },
      { category: 'cycling', slug: 'bike-tune-up', title: 'Bike tune-up' },
      { category: '3d_printing', slug: 'printer-maintenance', title: '3D printer maintenance' },
    ] as const;

    for (const row of expected) {
      const loaded = await sharedTemplate.getBySlug(row.category, row.slug);
      assert.ok(loaded, `missing official template ${row.category}/${row.slug}`);
      assert.equal(loaded.title, row.title);
      assert.equal(loaded.attributionName, OFFICIAL_RECKONER_ATTRIBUTION);
      assert.equal(loaded.slug, row.slug);
      assert.equal(loaded.category, row.category);
      assert.equal(
        officialTemplatePublicPath(row.category, row.slug),
        `/t/${templateCategoryToPathSegment(row.category)}/${row.slug}`,
      );
    }

    const photography = await sharedTemplate.getBySlug(
      'photography',
      'camera-bag-pack-out',
    );
    assert.ok(photography);
    assert.equal(photography.hasNestedInclude, true);
    assert.equal(photography.attributionName, 'Reckoner');

    const second = seedOfficialSharedTemplates(sharedTemplate);
    assert.equal(second.length, first.length);
    assert.equal(
      (await sharedTemplate.listPublic()).length,
      OFFICIAL_PUBLIC_TEMPLATES.length,
      're-seed must stay idempotent (stable ids)',
    );
  });

  it('imports an official nested snapshot into an editable owned library', async () => {
    const processes = createMemoryProcessRepository();
    const sharedTemplate = createMemorySharedTemplateAdapter({ processes });
    seedOfficialSharedTemplates(sharedTemplate);

    const published = await sharedTemplate.getBySlug(
      'photography',
      'camera-bag-pack-out',
    );
    assert.ok(published);

    const importerId = 'user_importer_official';
    const imported = await sharedTemplate.importToLibrary(published.id, importerId);
    assert.ok(imported.rootProcessId);
    assert.equal(imported.processIds.length, 2);

    const library = await processes.listProcesses(importerId);
    assert.equal(library.length, 2);
    assert.ok(library.every((process) => process.ownerId === importerId));

    const root = await processes.getProcess(imported.rootProcessId);
    assert.ok(root);
    assert.equal(root.title, 'Camera bag pack-out');

    const rootSteps = await processes.listSteps(root.id);
    const include = rootSteps.find((step) => step.childProcessId !== null);
    assert.ok(include);
    const child = await processes.getProcess(include.childProcessId as string);
    assert.ok(child);
    assert.equal(child.title, 'Camera body check');

    const renamed = await processes.updateProcess(root.id, {
      title: 'My weekend pack-out',
      notes: 'Edited after official import',
    });
    assert.equal(renamed.title, 'My weekend pack-out');

    const stillOfficial = await sharedTemplate.getBySlug(
      'photography',
      'camera-bag-pack-out',
    );
    assert.equal(stillOfficial?.title, 'Camera bag pack-out');
  });

  it('exposes public path helpers matching template-sharing docs', () => {
    assert.equal(
      officialTemplatePublicPath('photography', 'camera-bag-pack-out'),
      '/t/photography/camera-bag-pack-out',
    );
    assert.equal(
      officialTemplatePublicPath('cycling', 'bike-tune-up'),
      '/t/cycling/bike-tune-up',
    );
    assert.equal(
      officialTemplatePublicPath('3d_printing', 'printer-maintenance'),
      '/t/3d-printing/printer-maintenance',
    );
  });
});

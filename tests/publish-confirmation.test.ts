import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { createMemorySharedTemplateAdapter } from '../src/adapters/memory/shared-template';
import {
  buildPublishConfirmation,
  suggestTemplateSlug,
  TEMPLATE_CATEGORY_LABELS,
} from '../src/modules/shared-template/publish-confirmation';
import type { ProcessRepository } from '../src/ports/process-repository';
import {
  TEMPLATE_CATEGORIES,
  type PublicTemplateStep,
  type SharedTemplatePort,
} from '../src/ports/shared-template';

async function seedPackWithNested(processes: ProcessRepository, ownerId: string) {
  const body = await processes.createProcess({
    ownerId,
    title: 'Camera body check',
    notes: 'Nested readiness notes',
  });
  await processes.createStep({
    processId: body.id,
    body: 'Insert charged battery',
  });
  await processes.createStep({
    processId: body.id,
    body: 'Confirm card has space',
    notes: 'Format only if already offloaded',
    url: 'https://example.com/card-guide',
  });

  const pack = await processes.createProcess({
    ownerId,
    title: 'Camera bag pack-out',
    notes: 'Weekend shoot kit — my private packing prefs',
  });
  await processes.createStep({
    processId: pack.id,
    body: 'Power and media',
    kind: 'heading',
  });
  await processes.createStep({
    processId: pack.id,
    body: 'Camera body check',
    childProcessId: body.id,
  });
  await processes.createStep({
    processId: pack.id,
    body: 'Toss microfiber cloth',
    optional: true,
    notes: 'Keep one in the side pocket',
    url: 'https://example.com/cloth',
  });

  // Media stays on the private process — confirmation/publish must exclude it.
  return { pack, body };
}

describe('publish confirmation helpers', () => {
  it('suggestTemplateSlug builds a stable URL slug from the title', () => {
    assert.equal(suggestTemplateSlug('Camera bag pack-out'), 'camera-bag-pack-out');
    assert.equal(suggestTemplateSlug('  3D Printer!!!  '), '3d-printer');
    assert.equal(suggestTemplateSlug('---'), '');
  });

  it('exposes labels for every allowlisted category', () => {
    for (const category of TEMPLATE_CATEGORIES) {
      assert.equal(typeof TEMPLATE_CATEGORY_LABELS[category], 'string');
      assert.ok(TEMPLATE_CATEGORY_LABELS[category].length > 0);
    }
  });

  it('buildPublishConfirmation lists every public field and omits media', async () => {
    const processes = createMemoryProcessRepository();
    const ownerId = 'user_author';
    const { pack } = await seedPackWithNested(processes, ownerId);

    const preview = await buildPublishConfirmation(processes, {
      processId: pack.id,
      publisherUserId: ownerId,
    });

    assert.equal(preview.title, 'Camera bag pack-out');
    assert.match(preview.notes, /Weekend shoot kit/);
    assert.equal(preview.hasNestedInclude, true);
    assert.equal(preview.rootKey, 'root');
    assert.ok(preview.processes.length >= 2);

    const root = preview.processes.find((process) => process.key === preview.rootKey);
    assert.ok(root);
    assert.equal(root.title, 'Camera bag pack-out');
    assert.ok(root.steps.some((step) => step.body === 'Power and media' && step.kind === 'heading'));
    assert.ok(
      root.steps.some(
        (step) =>
          step.body === 'Toss microfiber cloth' &&
          step.optional === true &&
          step.notes.includes('side pocket') &&
          step.url === 'https://example.com/cloth',
      ),
    );

    const include = root.steps.find((step) => step.childKey !== null);
    assert.ok(include);
    const child = preview.processes.find((process) => process.key === include.childKey);
    assert.ok(child);
    assert.equal(child.title, 'Camera body check');
    assert.ok(child.steps.some((step) => step.url === 'https://example.com/card-guide'));
    assert.ok(child.steps.some((step) => step.notes.includes('offloaded')));

    assert.equal(preview.mediaExcluded, true);
    const json = JSON.stringify(preview);
    assert.equal(json.includes('storagePath'), false);
    assert.equal(json.includes('childProcessId'), false);
    assert.equal(json.includes('ownerId'), false);
    assert.equal(json.includes('"mimeType"'), false);
    assert.equal(json.includes('"localUri"'), false);
  });

  it('rejects confirmation preview for a non-owner', async () => {
    const processes = createMemoryProcessRepository();
    const pack = await processes.createProcess({
      ownerId: 'user_owner',
      title: 'Private',
      notes: 'n',
    });

    await assert.rejects(
      () =>
        buildPublishConfirmation(processes, {
          processId: pack.id,
          publisherUserId: 'user_intruder',
        }),
      /own/i,
    );
  });
});

describe('SharedTemplatePort publish options (confirmation → snapshot)', () => {
  it('publishFromProcess options create a public snapshot matching the confirmation preview', async () => {
    const processes = createMemoryProcessRepository();
    const sharing: SharedTemplatePort = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_author';
    const { pack } = await seedPackWithNested(processes, ownerId);

    const preview = await buildPublishConfirmation(processes, {
      processId: pack.id,
      publisherUserId: ownerId,
    });

    const published = await sharing.publishFromProcess(pack.id, {
      category: 'photography',
      slug: 'camera-bag-pack-out',
      attributionName: 'Alex Photographer',
      publisherUserId: ownerId,
    });

    assert.equal(published.category, 'photography');
    assert.equal(published.slug, 'camera-bag-pack-out');
    assert.equal(published.attributionName, 'Alex Photographer');
    assert.equal(published.title, preview.title);
    assert.equal(published.notes, preview.notes);
    assert.equal(published.hasNestedInclude, preview.hasNestedInclude);
    assert.equal(published.processes.length, preview.processes.length);

    for (const previewProcess of preview.processes) {
      const publishedProcess = published.processes.find((p) => p.key === previewProcess.key);
      assert.ok(publishedProcess);
      assert.equal(publishedProcess.title, previewProcess.title);
      assert.equal(publishedProcess.notes, previewProcess.notes);
      assert.equal(publishedProcess.steps.length, previewProcess.steps.length);
      for (let i = 0; i < previewProcess.steps.length; i += 1) {
        const expected: PublicTemplateStep = previewProcess.steps[i]!;
        const got: PublicTemplateStep = publishedProcess.steps[i]!;
        assert.deepEqual(
          {
            body: got.body,
            kind: got.kind,
            optional: got.optional,
            notes: got.notes,
            url: got.url,
            childKey: got.childKey,
          },
          {
            body: expected.body,
            kind: expected.kind,
            optional: expected.optional,
            notes: expected.notes,
            url: expected.url,
            childKey: expected.childKey,
          },
        );
      }
    }

    const bySource = await sharing.getBySourceProcess(pack.id, ownerId);
    assert.ok(bySource);
    assert.equal(bySource.id, published.id);
    assert.equal(bySource.slug, 'camera-bag-pack-out');
  });

  it('rejects invalid publish options (empty slug) and supports unpublish by source', async () => {
    const processes = createMemoryProcessRepository();
    const sharing = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_opts';
    const process = await processes.createProcess({
      ownerId,
      title: 'Bike tune-up',
      notes: 'Pre-ride',
    });
    await processes.createStep({ processId: process.id, body: 'Check tire pressure' });

    await assert.rejects(
      () =>
        sharing.publishFromProcess(process.id, {
          category: 'cycling',
          slug: '   ',
          attributionName: 'Rider',
          publisherUserId: ownerId,
        }),
      /slug/i,
    );

    const published = await sharing.publishFromProcess(process.id, {
      category: 'cycling',
      slug: suggestTemplateSlug('Bike tune-up'),
      attributionName: 'Rider',
      publisherUserId: ownerId,
    });
    assert.equal(published.slug, 'bike-tune-up');

    await sharing.unpublish(published.id);
    assert.equal(await sharing.getBySlug('cycling', 'bike-tune-up'), null);
    assert.equal(await sharing.getBySourceProcess(process.id, ownerId), null);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { createMemorySharedTemplateAdapter } from '../src/adapters/memory/shared-template';
import type { ProcessRepository } from '../src/ports/process-repository';
import type {
  PublicSharedTemplate,
  SharedTemplatePort,
} from '../src/ports/shared-template';

async function seedNestedPhotographyLibrary(processes: ProcessRepository, ownerId: string) {
  const body = await processes.createProcess({
    ownerId,
    title: 'Camera body check',
    notes: 'Private readiness notes with gear serials',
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
  await processes.pinProcess(body.id);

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
  });
  await processes.pinProcess(pack.id);
  await processes.archiveProcess(body.id);

  return { pack, body };
}

function assertPublicDtoShape(template: PublicSharedTemplate) {
  assert.equal(typeof template.id, 'string');
  assert.ok(template.id.length > 0);
  assert.equal(template.category, 'photography');
  assert.equal(template.slug, 'camera-bag-pack-out');
  assert.equal(template.title, 'Camera bag pack-out');
  assert.equal(template.attributionName, 'Alex Photographer');
  assert.equal(template.hasNestedInclude, true);
  assert.ok(template.publishedAt);
  assert.ok(template.updatedAt);
  assert.ok(Array.isArray(template.processes));

  const json = JSON.stringify(template);
  assert.equal(json.includes('ownerId'), false);
  assert.equal(json.includes('owner_id'), false);
  assert.equal(json.includes('pinnedAt'), false);
  assert.equal(json.includes('archivedAt'), false);
  assert.equal(json.includes('deletedAt'), false);
  assert.equal(json.includes('createdBy'), false);
  assert.equal(json.includes('updatedBy'), false);
  assert.equal(json.includes('publisherUserId'), false);
  assert.equal(json.includes('childProcessId'), false);
  assert.equal(json.includes('user_author'), false);
}

describe('SharedTemplatePort memory adapter', () => {
  it('publish snapshots public fields and omits private library/auth fields', async () => {
    const processes = createMemoryProcessRepository();
    const sharing: SharedTemplatePort = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_author';
    const { pack, body } = await seedNestedPhotographyLibrary(processes, ownerId);

    const published = await sharing.publishFromProcess(pack.id, {
      category: 'photography',
      slug: 'camera-bag-pack-out',
      attributionName: 'Alex Photographer',
      publisherUserId: ownerId,
    });

    assertPublicDtoShape(published);
    assert.match(published.notes, /Weekend shoot kit/);

    const bySlug = await sharing.getBySlug('photography', 'camera-bag-pack-out');
    assert.ok(bySlug);
    assertPublicDtoShape(bySlug);
    assert.equal(bySlug.id, published.id);

    const root = bySlug.processes.find((process) => process.key === bySlug.rootKey);
    assert.ok(root);
    assert.equal(root.title, 'Camera bag pack-out');
    assert.ok(root.steps.some((step) => step.body === 'Power and media' && step.kind === 'heading'));
    assert.ok(root.steps.some((step) => step.optional === true && step.body === 'Toss microfiber cloth'));

    const include = root.steps.find((step) => step.childKey !== null);
    assert.ok(include);
    const child = bySlug.processes.find((process) => process.key === include.childKey);
    assert.ok(child);
    assert.equal(child.title, 'Camera body check');
    assert.ok(child.steps.some((step) => step.url === 'https://example.com/card-guide'));
    assert.ok(child.steps.some((step) => step.notes.includes('offloaded')));

    // Live private process still has library UX fields; public DTO must not.
    const livePack = await processes.getProcess(pack.id);
    const liveBody = await processes.getProcess(body.id);
    assert.ok(livePack?.pinnedAt);
    assert.ok(liveBody?.archivedAt);
    assert.equal(livePack?.ownerId, ownerId);
  });

  it('listPublic returns only published templates and supports category/query filters', async () => {
    const processes = createMemoryProcessRepository();
    const sharing = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_list';

    const bike = await processes.createProcess({
      ownerId,
      title: 'Bike tune-up',
      notes: 'Pre-ride checklist before a long ride.',
    });
    await processes.createStep({ processId: bike.id, body: 'Check tire pressure' });

    const printer = await processes.createProcess({
      ownerId,
      title: '3D printer maintenance',
      notes: 'Between prints.',
    });
    await processes.createStep({ processId: printer.id, body: 'Clear bed' });

    await sharing.publishFromProcess(bike.id, {
      category: 'cycling',
      slug: 'bike-tune-up',
      attributionName: 'Reckoner',
      publisherUserId: ownerId,
    });
    const printerTemplate = await sharing.publishFromProcess(printer.id, {
      category: '3d_printing',
      slug: 'printer-maintenance',
      attributionName: 'Reckoner',
      publisherUserId: ownerId,
    });

    const all = await sharing.listPublic();
    assert.equal(all.length, 2);

    const cyclingOnly = await sharing.listPublic({ category: 'cycling' });
    assert.equal(cyclingOnly.length, 1);
    assert.equal(cyclingOnly[0]?.slug, 'bike-tune-up');

    const queried = await sharing.listPublic({ query: 'printer' });
    assert.equal(queried.length, 1);
    assert.equal(queried[0]?.id, printerTemplate.id);

    await sharing.unpublish(printerTemplate.id);
    assert.equal((await sharing.listPublic()).length, 1);
    assert.equal(await sharing.getBySlug('3d_printing', 'printer-maintenance'), null);
  });

  it('importToLibrary creates editable owned nested processes and returns analytics ids', async () => {
    const processes = createMemoryProcessRepository();
    const sharing = createMemorySharedTemplateAdapter({ processes });
    const authorId = 'user_author';
    const importerId = 'user_importer';
    const { pack } = await seedNestedPhotographyLibrary(processes, authorId);

    const published = await sharing.publishFromProcess(pack.id, {
      category: 'photography',
      slug: 'camera-bag-pack-out',
      attributionName: 'Alex Photographer',
      publisherUserId: authorId,
    });

    const imported = await sharing.importToLibrary(published.id, importerId);
    assert.ok(imported.rootProcessId);
    assert.ok(imported.processIds.includes(imported.rootProcessId));
    assert.equal(imported.processIds.length, 2);

    const library = await processes.listProcesses(importerId);
    assert.equal(library.length, 2);
    assert.ok(library.every((process) => process.ownerId === importerId));
    assert.ok(library.every((process) => process.pinnedAt === null));
    assert.ok(library.every((process) => process.archivedAt === null));

    const root = await processes.getProcess(imported.rootProcessId);
    assert.ok(root);
    assert.equal(root.title, 'Camera bag pack-out');
    assert.equal(root.ownerId, importerId);

    const rootSteps = await processes.listSteps(root.id);
    const include = rootSteps.find((step) => step.childProcessId !== null);
    assert.ok(include);
    assert.ok(imported.processIds.includes(include.childProcessId as string));

    const child = await processes.getProcess(include.childProcessId as string);
    assert.ok(child);
    assert.equal(child.ownerId, importerId);
    assert.equal(child.title, 'Camera body check');

    const renamed = await processes.updateProcess(root.id, {
      title: 'My weekend pack-out',
      notes: 'Edited after import',
    });
    assert.equal(renamed.title, 'My weekend pack-out');

    // Publisher library unchanged; no live sync.
    const authorLibrary = await processes.listProcesses(authorId);
    assert.ok(authorLibrary.some((process) => process.title === 'Camera bag pack-out'));
    assert.equal(
      authorLibrary.some((process) => process.title === 'My weekend pack-out'),
      false,
    );
  });

  it('rejects publish from a non-owner and duplicate published slug', async () => {
    const processes = createMemoryProcessRepository();
    const sharing = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_owner';
    const process = await processes.createProcess({
      ownerId,
      title: 'Solo checklist',
      notes: 'Mine',
    });
    await processes.createStep({ processId: process.id, body: 'Do the thing' });

    await assert.rejects(
      () =>
        sharing.publishFromProcess(process.id, {
          category: 'other',
          slug: 'solo-checklist',
          attributionName: 'Intruder',
          publisherUserId: 'user_intruder',
        }),
      /own/i,
    );

    await sharing.publishFromProcess(process.id, {
      category: 'other',
      slug: 'solo-checklist',
      attributionName: 'Owner',
      publisherUserId: ownerId,
    });

    await assert.rejects(
      () =>
        sharing.publishFromProcess(process.id, {
          category: 'other',
          slug: 'solo-checklist',
          attributionName: 'Owner',
          publisherUserId: ownerId,
        }),
      /slug/i,
    );
  });

  it('unpublish hides the public page; republish refreshes snapshot and restores visibility', async () => {
    const processes = createMemoryProcessRepository();
    const sharing = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_republish';

    const process = await processes.createProcess({
      ownerId,
      title: 'Weekend pack',
      notes: 'First public notes',
    });
    await processes.createStep({ processId: process.id, body: 'Pack bag' });

    const published = await sharing.publishFromProcess(process.id, {
      category: 'camping',
      slug: 'weekend-pack',
      attributionName: 'Camper',
      publisherUserId: ownerId,
    });

    await sharing.unpublish(published.id);
    assert.equal(await sharing.getBySlug('camping', 'weekend-pack'), null);

    await processes.updateProcess(process.id, {
      title: 'Weekend pack v2',
      notes: 'Updated notes after unpublish',
    });
    await processes.createStep({ processId: process.id, body: 'Fill water' });

    const again = await sharing.republish(published.id, {
      publisherUserId: ownerId,
      attributionName: 'Camper',
    });

    assert.equal(again.id, published.id);
    assert.equal(again.slug, 'weekend-pack');
    assert.equal(again.title, 'Weekend pack v2');
    assert.match(again.notes, /Updated notes/);
    assert.equal(again.processes[0]?.steps.length, 2);

    const visible = await sharing.getBySlug('camping', 'weekend-pack');
    assert.ok(visible);
    assert.equal(visible.title, 'Weekend pack v2');
  });

  it('import of unpublished template fails; second import creates a separate copy', async () => {
    const processes = createMemoryProcessRepository();
    const sharing = createMemorySharedTemplateAdapter({ processes });
    const ownerId = 'user_once';
    const importerId = 'user_twice';

    const process = await processes.createProcess({
      ownerId,
      title: 'Simple',
      notes: 'n',
    });
    await processes.createStep({ processId: process.id, body: 'Step' });

    const published = await sharing.publishFromProcess(process.id, {
      category: 'makers',
      slug: 'simple',
      attributionName: 'Maker',
      publisherUserId: ownerId,
    });

    await sharing.unpublish(published.id);
    await assert.rejects(() => sharing.importToLibrary(published.id, importerId), /publish/i);

    await sharing.republish(published.id, { publisherUserId: ownerId });
    const first = await sharing.importToLibrary(published.id, importerId);
    const second = await sharing.importToLibrary(published.id, importerId);
    assert.notEqual(first.rootProcessId, second.rootProcessId);
    assert.equal((await processes.listProcesses(importerId)).length, 2);
  });
});

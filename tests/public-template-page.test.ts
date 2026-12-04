import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMemoryAnalyticsAdapter } from '../src/adapters/memory/analytics';
import { createMemoryProcessRepository } from '../src/adapters/memory/process-repository';
import { createMemorySharedTemplateAdapter } from '../src/adapters/memory/shared-template';
import {
  parseTemplateCategoryParam,
  templateCategoryToPathSegment,
} from '../src/modules/shared-template/parse-category';
import {
  buildPublicTemplateMetaDescription,
  viewPublicTemplate,
} from '../src/modules/shared-template/view-public-template';

describe('parseTemplateCategoryParam', () => {
  it('accepts allowlisted categories and hyphenated URL segments', () => {
    assert.equal(parseTemplateCategoryParam('photography'), 'photography');
    assert.equal(parseTemplateCategoryParam('3d-printing'), '3d_printing');
    assert.equal(parseTemplateCategoryParam('3d_printing'), '3d_printing');
    assert.equal(templateCategoryToPathSegment('3d_printing'), '3d-printing');
  });

  it('rejects unknown or empty categories', () => {
    assert.equal(parseTemplateCategoryParam(''), null);
    assert.equal(parseTemplateCategoryParam('not-a-hobby'), null);
    assert.equal(parseTemplateCategoryParam(undefined), null);
  });
});

describe('viewPublicTemplate', () => {
  it('loads a published snapshot and emits template_viewed once without content props', async () => {
    const processes = createMemoryProcessRepository();
    const sharedTemplate = createMemorySharedTemplateAdapter({ processes });
    const analytics = createMemoryAnalyticsAdapter();
    const viewedLedger = new Set<string>();

    const seeded = sharedTemplate.seedPublished({
      id: 'tmpl_public_1',
      category: 'photography',
      slug: 'camera-bag-pack-out',
      attributionName: 'Reckoner',
      title: 'Camera bag pack-out',
      notes: 'Weekend shoot kit with nested body check',
      hasNestedInclude: true,
      processes: [
        {
          key: 'root',
          title: 'Camera bag pack-out',
          notes: 'Weekend shoot kit with nested body check',
          steps: [
            {
              body: 'Charge spare batteries',
              kind: 'action',
              optional: false,
              notes: 'Private tip must not appear in analytics',
              url: 'https://example.com/battery',
              position: 'a0',
              childKey: null,
            },
          ],
        },
      ],
    });

    const first = await viewPublicTemplate({
      sharedTemplate,
      analytics,
      category: 'photography',
      slug: 'camera-bag-pack-out',
      anonymousId: 'anon_view_1',
      viewedLedger,
      now: () => new Date('2026-12-04T21:00:00.000Z'),
    });

    assert.equal(first.trackedView, true);
    assert.ok(first.template);
    assert.equal(first.template?.id, seeded.id);
    assert.equal(first.template?.title, 'Camera bag pack-out');
    assert.equal(first.template?.attributionName, 'Reckoner');
    assert.equal(first.template?.hasNestedInclude, true);

    assert.equal(analytics.events.length, 1);
    const event = analytics.events[0]!;
    assert.equal(event.name, 'template_viewed');
    assert.equal(event.properties.event_version, 1);
    assert.equal(event.properties.surface, 'public_template');
    assert.equal(event.properties.user_id, null);
    assert.equal(event.properties.anonymous_id, 'anon_view_1');
    assert.equal(event.properties.template_id, 'tmpl_public_1');
    assert.equal(event.properties.template_category, 'photography');
    assert.equal(event.properties.has_nested_include, true);
    assert.equal(event.properties.occurred_at, '2026-12-04T21:00:00.000Z');

    const propsJson = JSON.stringify(event.properties);
    assert.equal(propsJson.includes('Camera bag'), false);
    assert.equal(propsJson.includes('Weekend shoot'), false);
    assert.equal(propsJson.includes('Charge spare'), false);
    assert.equal(propsJson.includes('Private tip'), false);
    assert.equal(propsJson.includes('example.com'), false);
    assert.equal(propsJson.includes('Reckoner'), false);

    const second = await viewPublicTemplate({
      sharedTemplate,
      analytics,
      category: 'photography',
      slug: 'camera-bag-pack-out',
      anonymousId: 'anon_view_1',
      viewedLedger,
    });
    assert.equal(second.trackedView, false);
    assert.equal(analytics.events.length, 1);
  });

  it('returns null and skips analytics for missing or unpublished templates', async () => {
    const processes = createMemoryProcessRepository();
    const sharedTemplate = createMemorySharedTemplateAdapter({ processes });
    const analytics = createMemoryAnalyticsAdapter();

    const missing = await viewPublicTemplate({
      sharedTemplate,
      analytics,
      category: 'cycling',
      slug: 'missing-tune-up',
      anonymousId: 'anon_missing',
    });
    assert.equal(missing.template, null);
    assert.equal(missing.trackedView, false);
    assert.equal(analytics.events.length, 0);

    const published = sharedTemplate.seedPublished({
      category: 'cycling',
      slug: 'bike-tune-up',
      attributionName: 'Alex',
      title: 'Bike tune-up',
    });
    await sharedTemplate.unpublish(published.id);

    const unpublished = await viewPublicTemplate({
      sharedTemplate,
      analytics,
      category: 'cycling',
      slug: 'bike-tune-up',
      anonymousId: 'anon_missing',
    });
    assert.equal(unpublished.template, null);
    assert.equal(unpublished.trackedView, false);
    assert.equal(analytics.events.length, 0);
  });

  it('public DTO and meta description omit private identity fields', () => {
    const processes = createMemoryProcessRepository();
    const sharedTemplate = createMemorySharedTemplateAdapter({ processes });
    const template = sharedTemplate.seedPublished({
      category: 'makers',
      slug: 'bench-reset',
      attributionName: 'Sam Maker',
      title: 'Bench reset',
      notes: 'Clear the bench before the next build session.',
      publisherUserId: 'user_secret_owner',
    });

    const json = JSON.stringify(template);
    assert.equal(json.includes('user_secret_owner'), false);
    assert.equal(json.includes('publisherUserId'), false);
    assert.equal(json.includes('ownerId'), false);
    assert.equal(json.includes('@'), false);

    const description = buildPublicTemplateMetaDescription(template);
    assert.ok(description.includes('Clear the bench'));
    assert.equal(description.includes('user_secret'), false);
  });
});

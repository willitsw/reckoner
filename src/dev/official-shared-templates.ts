import {
  type MemorySharedTemplateAdapter,
  type SeedPublishedSharedTemplateInput,
} from '@/src/adapters/memory/shared-template';
import { rankBetween } from '@/src/domain/rank';
import { LAUNCH_TEMPLATES } from '@/src/dev/launch-templates';
import type { ProcessSpec } from '@/src/dev/process-seed';
import { templateCategoryToPathSegment } from '@/src/modules/shared-template/parse-category';
import type {
  PublicSharedTemplate,
  PublicTemplateProcess,
  SharedTemplateId,
  TemplateCategory,
} from '@/src/ports/shared-template';

/** Display attribution for official Reckoner seeds (source=Reckoner). */
export const OFFICIAL_RECKONER_ATTRIBUTION = 'Reckoner';

/**
 * Official public snapshots derived from `LAUNCH_TEMPLATES` (reckoner-8dw.16).
 * Stable `/t/{category}/{slug}` URLs for community posts and SEO.
 *
 * Only root launch workflows are public pages; nested children (e.g. camera
 * body check) are inlined into the parent snapshot.
 */
export type OfficialPublicTemplateDef = {
  /** Stable opaque id for memory + docs; SQL seed uses UUIDs (see supabase/seed). */
  id: SharedTemplateId;
  category: TemplateCategory;
  slug: string;
  /** Key of the root ProcessSpec inside `LAUNCH_TEMPLATES`. */
  rootSpecKey: string;
};

export const OFFICIAL_PUBLIC_TEMPLATES: readonly OfficialPublicTemplateDef[] = [
  {
    id: 'tmpl_official_photography_camera-bag-pack-out',
    category: 'photography',
    slug: 'camera-bag-pack-out',
    rootSpecKey: 'camera-bag',
  },
  {
    id: 'tmpl_official_cycling_bike-tune-up',
    category: 'cycling',
    slug: 'bike-tune-up',
    rootSpecKey: 'bike-tune',
  },
  {
    id: 'tmpl_official_3d_printing_printer-maintenance',
    category: '3d_printing',
    slug: 'printer-maintenance',
    rootSpecKey: 'printer-maint',
  },
] as const;

export function officialTemplatePublicPath(
  category: TemplateCategory,
  slug: string,
): string {
  return `/t/${templateCategoryToPathSegment(category)}/${slug}`;
}

export function officialTemplateId(category: TemplateCategory, slug: string): SharedTemplateId {
  const found = OFFICIAL_PUBLIC_TEMPLATES.find(
    (template) => template.category === category && template.slug === slug,
  );
  if (!found) {
    throw new Error(`No official template for ${category}/${slug}`);
  }
  return found.id;
}

/**
 * Build a self-contained public snapshot payload from launch ProcessSpecs.
 * Root key is always `root`; nested include keys keep their ProcessSpec keys.
 */
export function buildOfficialSnapshotPayload(
  rootSpecKey: string,
  specs: readonly ProcessSpec[] = LAUNCH_TEMPLATES,
): {
  rootKey: string;
  processes: PublicTemplateProcess[];
  hasNestedInclude: boolean;
  title: string;
  notes: string;
} {
  const byKey = new Map(specs.map((spec) => [spec.key, spec]));
  const root = byKey.get(rootSpecKey);
  if (!root) {
    throw new Error(`Launch template spec not found: ${rootSpecKey}`);
  }

  const orderedKeys: string[] = [];
  const visited = new Set<string>();
  const queue: string[] = [rootSpecKey];

  while (queue.length > 0) {
    const key = queue.shift() as string;
    if (visited.has(key)) continue;
    visited.add(key);
    orderedKeys.push(key);
    const spec = byKey.get(key);
    if (!spec) continue;
    for (const step of spec.steps) {
      if (step.include && !visited.has(step.include)) {
        queue.push(step.include);
      }
    }
  }

  const keyMap = new Map<string, string>();
  keyMap.set(rootSpecKey, 'root');
  for (const key of orderedKeys) {
    if (key === rootSpecKey) continue;
    if (!byKey.has(key)) {
      throw new Error(`Included launch template spec not found: ${key}`);
    }
    keyMap.set(key, key);
  }

  let hasNestedInclude = false;
  const processes: PublicTemplateProcess[] = [];

  for (const key of orderedKeys) {
    const spec = byKey.get(key);
    if (!spec) continue;
    const snapshotKey = keyMap.get(key) as string;
    let lastPosition: string | null = null;
    const steps = spec.steps.map((step) => {
      const position = rankBetween(lastPosition, null, '');
      lastPosition = position;
      const childKey = step.include ? (keyMap.get(step.include) ?? null) : null;
      if (childKey) hasNestedInclude = true;
      return {
        body: step.body,
        kind: step.kind ?? ('action' as const),
        optional: step.optional ?? false,
        notes: step.notes ?? '',
        url: step.url ?? null,
        position,
        childKey,
      };
    });
    processes.push({
      key: snapshotKey,
      title: spec.title,
      notes: spec.notes ?? '',
      steps,
    });
  }

  return {
    rootKey: 'root',
    processes,
    hasNestedInclude,
    title: root.title,
    notes: root.notes ?? '',
  };
}

export function buildOfficialSeedInput(
  def: OfficialPublicTemplateDef,
): SeedPublishedSharedTemplateInput {
  const payload = buildOfficialSnapshotPayload(def.rootSpecKey);
  return {
    id: def.id,
    category: def.category,
    slug: def.slug,
    attributionName: OFFICIAL_RECKONER_ATTRIBUTION,
    title: payload.title,
    notes: payload.notes,
    rootKey: payload.rootKey,
    hasNestedInclude: payload.hasNestedInclude,
    processes: payload.processes,
    publisherUserId: 'publisher_reckoner_official',
  };
}

/**
 * Seed official Reckoner snapshots into the memory SharedTemplate adapter.
 * Idempotent: stable ids overwrite the same Map entries on re-seed.
 * Works offline — no network / DB required.
 */
export function seedOfficialSharedTemplates(
  sharedTemplate: Pick<MemorySharedTemplateAdapter, 'seedPublished'>,
): PublicSharedTemplate[] {
  return OFFICIAL_PUBLIC_TEMPLATES.map((def) =>
    sharedTemplate.seedPublished(buildOfficialSeedInput(def)),
  );
}

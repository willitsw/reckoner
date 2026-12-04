import { trackAnalyticsEvent } from '@/src/modules/analytics/track-event';
import type { AnalyticsPort } from '@/src/ports/analytics';
import type {
  PublicSharedTemplate,
  SharedTemplatePort,
  TemplateCategory,
} from '@/src/ports/shared-template';

export type ViewPublicTemplateOptions = {
  sharedTemplate: SharedTemplatePort;
  analytics: AnalyticsPort;
  category: TemplateCategory;
  slug: string;
  /** Opaque pre-auth id for funnel joins (docs/analytics-taxonomy.md). */
  anonymousId: string;
  /**
   * Session ledger so a meaningful view fires `template_viewed` once per
   * category+slug (or template id). Prefetch/remount spam should share a ledger.
   */
  viewedLedger?: Set<string>;
  now?: () => Date;
};

export type ViewPublicTemplateResult = {
  template: PublicSharedTemplate | null;
  /** True when this call emitted `template_viewed`. */
  trackedView: boolean;
};

function viewLedgerKey(category: TemplateCategory, slug: string, templateId: string): string {
  return `${category}/${slug}:${templateId}`;
}

/**
 * Load a published public snapshot and emit `template_viewed` once.
 *
 * Analytics properties follow docs/analytics-taxonomy.md + analytics-privacy.md:
 * opaque `template_id`, allowlisted `template_category`, and
 * `has_nested_include` only — never titles, notes, step bodies, or URLs.
 */
export async function viewPublicTemplate(
  options: ViewPublicTemplateOptions,
): Promise<ViewPublicTemplateResult> {
  const slug = options.slug.trim();
  if (!slug) {
    return { template: null, trackedView: false };
  }

  const template = await options.sharedTemplate.getBySlug(options.category, slug);
  if (!template) {
    return { template: null, trackedView: false };
  }

  const ledger = options.viewedLedger;
  const key = viewLedgerKey(options.category, slug, template.id);
  if (ledger?.has(key)) {
    return { template, trackedView: false };
  }

  const occurredAt = (options.now ?? (() => new Date()))().toISOString();
  try {
    await trackAnalyticsEvent(options.analytics, 'template_viewed', {
      event_version: 1,
      occurred_at: occurredAt,
      surface: 'public_template',
      user_id: null,
      anonymous_id: options.anonymousId,
      template_id: template.id,
      template_category: template.category,
      has_nested_include: template.hasNestedInclude,
    });
  } catch {
    // View analytics must not block the public page.
  }

  ledger?.add(key);
  return { template, trackedView: true };
}

/** Truncate public notes into a crawlable meta description (no private fields). */
export function buildPublicTemplateMetaDescription(
  template: PublicSharedTemplate,
  maxLen = 160,
): string {
  const raw = template.notes.trim() || `${template.title} — a Reckoner checklist template.`;
  if (raw.length <= maxLen) return raw;
  return `${raw.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

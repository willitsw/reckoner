import {
  TEMPLATE_CATEGORIES,
  type TemplateCategory,
} from '@/src/ports/shared-template';

/**
 * Map a URL path segment (`photography`, `3d-printing`) onto the allowlisted
 * `TemplateCategory` enum (`3d_printing`). Invalid → null.
 */
export function parseTemplateCategoryParam(
  raw: string | undefined | null,
): TemplateCategory | null {
  if (raw == null) return null;
  const normalized = raw.trim().toLowerCase().replace(/-/g, '_');
  if (!normalized) return null;
  if ((TEMPLATE_CATEGORIES as readonly string[]).includes(normalized)) {
    return normalized as TemplateCategory;
  }
  return null;
}

/** Path segment for `/t/{category}/{slug}` (underscores → hyphens). */
export function templateCategoryToPathSegment(category: TemplateCategory): string {
  return category.replace(/_/g, '-');
}

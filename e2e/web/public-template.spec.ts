import { expect, test } from '@playwright/test';

import { byTestId, seedE2ESharedTemplate, typeInto } from './helpers';

const nestedCameraSeed = {
  id: 'tmpl_e2e_camera',
  category: 'photography' as const,
  slug: 'camera-bag-pack-out',
  attributionName: 'Reckoner',
  title: 'Camera bag pack-out',
  notes: 'Weekend shoot kit. Nested body check stays current.',
  hasNestedInclude: true,
  processes: [
    {
      key: 'root',
      title: 'Camera bag pack-out',
      notes: 'Weekend shoot kit. Nested body check stays current.',
      steps: [
        {
          body: 'Power and media',
          kind: 'heading' as const,
          optional: false,
          notes: '',
          url: null,
          position: 'a0',
          childKey: null,
        },
        {
          body: 'Charge spare batteries',
          kind: 'action' as const,
          optional: false,
          notes: 'Keep one in the charger pouch',
          url: null,
          position: 'a1',
          childKey: null,
        },
        {
          body: 'Camera body check',
          kind: 'action' as const,
          optional: false,
          notes: '',
          url: null,
          position: 'a2',
          childKey: 'nested_body',
        },
      ],
    },
    {
      key: 'nested_body',
      title: 'Camera body check',
      notes: 'Reusable readiness check',
      steps: [
        {
          body: 'Insert charged battery',
          kind: 'action' as const,
          optional: false,
          notes: '',
          url: null,
          position: 'b0',
          childKey: null,
        },
      ],
    },
  ],
};

test.describe('public template page', () => {
  test('renders crawlable brand, title, attribution, outline, and CTA without auth', async ({
    page,
  }) => {
    // Full navigation remounts the JS bundle and clears memory adapters, so seed
    // on the public page itself; the E2E seam dispatches a refresh event.
    await page.goto('/t/photography/camera-bag-pack-out');
    await expect(byTestId(page, 'public-template-screen')).toBeVisible();
    await expect(byTestId(page, 'public-template-missing')).toBeVisible();

    await seedE2ESharedTemplate(page, nestedCameraSeed);

    await expect(byTestId(page, 'public-template-title')).toHaveText('Camera bag pack-out');
    await expect(byTestId(page, 'public-template-attribution')).toContainText('Reckoner');
    await expect(byTestId(page, 'public-template-summary')).toContainText('Weekend shoot kit');
    await expect(byTestId(page, 'public-template-cta')).toBeVisible();
    await expect(page.getByText('Charge spare batteries')).toBeVisible();
    await expect(byTestId(page, 'public-template-nested-nested_body')).toContainText(
      'Camera body check',
    );
    await expect(page.getByText('Insert charged battery')).toBeVisible();

    // No private identity / auth gate chrome on the public page.
    await expect(byTestId(page, 'sign-in-screen')).toHaveCount(0);
    await expect(page.getByText(/@/)).toHaveCount(0);

    const title = await page.title();
    expect(title).toContain('Camera bag pack-out');
    expect(title).toContain('Reckoner');

    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description ?? '').toContain('Weekend shoot kit');

    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
    expect(ogTitle).toBe('Camera bag pack-out');

    await byTestId(page, 'public-template-cta').click();
    await expect(byTestId(page, 'early-access-screen')).toBeVisible();
    expect(page.url()).toContain('template_id=tmpl_e2e_camera');
    expect(page.url()).toContain('source=public_template');
  });

  test('missing slug shows not-found state without forcing sign-in', async ({ page }) => {
    await page.goto('/t/photography/does-not-exist');
    await expect(byTestId(page, 'public-template-missing')).toBeVisible();
    await expect(byTestId(page, 'sign-in-screen')).toHaveCount(0);
  });

  test('signed-out CTA handoff resumes import after sign-in into an editable copy', async ({
    page,
  }) => {
    // Stay on one JS bundle: page.goto remounts memory auth/adapters.
    await page.goto('/t/photography/camera-bag-pack-out');
    await expect(byTestId(page, 'public-template-screen')).toBeVisible();

    await seedE2ESharedTemplate(page, {
      ...nestedCameraSeed,
      id: 'tmpl_e2e_import',
    });

    await expect(byTestId(page, 'public-template-cta')).toHaveText('Import to Reckoner');
    await byTestId(page, 'public-template-cta').click();
    await expect(byTestId(page, 'early-access-screen')).toBeVisible();
    expect(page.url()).toContain('template_id=tmpl_e2e_import');

    await byTestId(page, 'early-access-sign-in-link').click();
    await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
    expect(page.url()).toContain('template_id=tmpl_e2e_import');

    await typeInto(page, 'sign-in-email', 'import-e2e@example.com');
    await typeInto(page, 'sign-in-password', 'secret-password');
    await byTestId(page, 'sign-in-submit').click();

    // Prefer library row over the still-mounted (hidden) public template title.
    const importedRow = page.getByRole('button', { name: 'Camera bag pack-out', exact: true });
    await expect(importedRow).toBeVisible();
    await importedRow.click();
    await expect(byTestId(page, 'process-screen')).toBeVisible();
    await expect(byTestId(page, 'process-title')).toHaveValue('Camera bag pack-out');
    await expect(byTestId(page, 'process-notes')).toHaveValue(/Weekend shoot kit/);
    await expect(byTestId(page, 'process-empty-steps')).toHaveCount(0);
    await expect(byTestId(page, 'process-screen').getByPlaceholder('Step').nth(0)).toHaveValue(
      'Charge spare batteries',
    );

    await typeInto(page, 'process-title', 'My imported pack-out');
    await expect(byTestId(page, 'process-title')).toHaveValue('My imported pack-out');
  });
});

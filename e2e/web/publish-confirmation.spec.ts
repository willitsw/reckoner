import { expect, test } from '@playwright/test';

import {
  addNamedProcessFromLibrary,
  addStep,
  byTestId,
  createNamedProcess,
  includeProcessByTitle,
  signIn,
  stepIdForBody,
  typeInto,
} from './helpers';

test.describe('publish confirmation UI', () => {
  test('lists public fields, publishes with category/slug, and supports unpublish', async ({
    page,
  }) => {
    await createNamedProcess(page, 'Camera body check');
    await addStep(page, 'Insert charged battery');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Camera bag pack-out');
    await typeInto(page, 'process-notes', 'Weekend shoot kit — review before publish');
    await addStep(page, 'Power and media');
    const headingId = await stepIdForBody(page, 'Power and media');
    await byTestId(page, `step-kind-${headingId}-heading`).click();

    await addStep(page, 'Charge spare batteries');
    const actionId = await stepIdForBody(page, 'Charge spare batteries');
    await typeInto(page, `step-notes-${actionId}`, 'Keep one in the charger pouch');
    await typeInto(page, `step-url-${actionId}`, 'https://example.com/battery');
    await includeProcessByTitle(page, 'Camera body check');

    await byTestId(page, 'process-publish').click();
    await expect(byTestId(page, 'publish-confirmation-screen')).toBeVisible();
    await expect(byTestId(page, 'publish-confirmation-title')).toHaveText('Camera bag pack-out');
    await expect(byTestId(page, 'publish-confirmation-notes')).toContainText('Weekend shoot kit');
    await expect(byTestId(page, 'publish-confirmation-media-excluded')).toBeVisible();
    await expect(byTestId(page, 'publish-confirmation-nested-title-0')).toHaveText(
      'Camera body check',
    );
    await expect(page.getByText('Charge spare batteries')).toBeVisible();
    await expect(page.getByText('Keep one in the charger pouch')).toBeVisible();
    await expect(page.getByText('https://example.com/battery')).toBeVisible();
    await expect(page.getByText('Insert charged battery')).toBeVisible();

    await byTestId(page, 'publish-confirmation-category-photography').click();
    await typeInto(page, 'publish-confirmation-slug', 'camera-bag-pack-out-e2e');
    await typeInto(page, 'publish-confirmation-attribution', 'Alex Photographer');
    await expect(byTestId(page, 'publish-confirmation-path')).toContainText(
      '/t/photography/camera-bag-pack-out-e2e',
    );

    await byTestId(page, 'publish-confirmation-submit').click();
    await expect(byTestId(page, 'publish-confirmation-published')).toBeVisible();
    await expect(byTestId(page, 'publish-confirmation-published')).toContainText(
      '/t/photography/camera-bag-pack-out-e2e',
    );

    await byTestId(page, 'publish-confirmation-unpublish').click();
    await byTestId(page, 'publish-confirmation-unpublish-confirm').click();
    await expect(byTestId(page, 'publish-confirmation-submit')).toBeVisible();
    await expect(byTestId(page, 'publish-confirmation-published')).toHaveCount(0);
  });

  test('publish entry is available from the process toolbar after sign-in', async ({ page }) => {
    await signIn(page);
    await addNamedProcessFromLibrary(page, 'Simple publish entry');
    await expect(byTestId(page, 'process-publish')).toBeVisible();
    await byTestId(page, 'process-publish').click();
    await expect(byTestId(page, 'publish-confirmation-screen')).toBeVisible();
    await expect(byTestId(page, 'publish-confirmation-title')).toHaveText('Simple publish entry');
  });
});

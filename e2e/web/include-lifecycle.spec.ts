import { expect, test } from '@playwright/test';

import {
  addNamedProcessFromLibrary,
  addStep,
  byTestId,
  createNamedProcess,
  includeProcessByTitle,
  typeInto,
} from './helpers';

test.describe('include lifecycle', () => {
  test('change and remove update the include label', async ({ page }) => {
    await createNamedProcess(page, 'Gear checklist');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Camp kitchen');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Day hike');
    await addStep(page, 'Pack gear');
    await includeProcessByTitle(page, 'Gear checklist');

    await byTestId(page, 'step-include-change').click();
    await expect(byTestId(page, 'include-picker')).toBeVisible();
    await page
      .locator('[data-testid^="include-picker-row-"]')
      .filter({ hasText: 'Camp kitchen' })
      .click();
    await expect(page.getByText('Includes Camp kitchen')).toBeVisible();
    await expect(page.getByText('Includes Gear checklist')).toHaveCount(0);

    await byTestId(page, 'step-include-remove').click();
    await expect(byTestId(page, 'step-include')).toBeVisible();
    await expect(page.getByText('Include a process')).toBeVisible();
    await expect(byTestId(page, 'step-include-open')).toHaveCount(0);
    await expect(byTestId(page, 'step-include-change')).toHaveCount(0);
  });

  test('picker search filters candidates and cancel leaves the step unchanged', async ({
    page,
  }) => {
    await createNamedProcess(page, 'Pack camera');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Bike tune-up');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Day hike');
    await addStep(page, 'Pack gear');
    await byTestId(page, 'process-dismiss-keyboard').click();
    await byTestId(page, 'step-include').click();
    await expect(byTestId(page, 'include-picker')).toBeVisible();

    await typeInto(page, 'include-picker-search', 'bike');
    await expect(
      page.locator('[data-testid^="include-picker-row-"]').filter({ hasText: 'Bike tune-up' }),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid^="include-picker-row-"]').filter({ hasText: 'Pack camera' }),
    ).toHaveCount(0);

    await byTestId(page, 'include-picker-cancel').click();
    await expect(byTestId(page, 'include-picker')).toHaveCount(0);
    await expect(byTestId(page, 'step-include')).toBeVisible();
    await expect(page.getByText('Include a process')).toBeVisible();
  });

  test('create from picker attaches the new process and navigates to it', async ({ page }) => {
    await createNamedProcess(page, 'Day hike');
    await addStep(page, 'Pack gear');
    await byTestId(page, 'process-dismiss-keyboard').click();
    await byTestId(page, 'step-include').click();
    await expect(byTestId(page, 'include-picker')).toBeVisible();
    await byTestId(page, 'include-picker-new').click();

    // Expo Router keeps the parent process screen mounted under the child.
    await expect(page.getByRole('heading', { name: 'Untitled' })).toBeVisible();
    await expect(byTestId(page, 'include-picker')).toHaveCount(0);
    await expect(byTestId(page, 'process-title').last()).toHaveValue('');

    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Day hike' })).toBeVisible();
    await expect(byTestId(page, 'step-include-open')).toBeVisible();
    await expect(page.getByText('Includes Untitled')).toBeVisible();
  });

  test('deleted include shows unavailable and offers Remove only', async ({ page }) => {
    await createNamedProcess(page, 'Gear checklist');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Day hike');
    await addStep(page, 'Pack gear');
    await includeProcessByTitle(page, 'Gear checklist');

    await byTestId(page, 'step-include-open').click();
    await expect(page.getByRole('heading', { name: 'Gear checklist' })).toBeVisible();
    await expect(byTestId(page, 'process-title').last()).toHaveValue('Gear checklist');

    const childDelete = byTestId(page, 'process-delete').last();
    await childDelete.scrollIntoViewIfNeeded();
    await childDelete.click();
    await byTestId(page, 'process-delete-confirm').last().click();

    await expect(page.getByRole('heading', { name: 'Day hike' })).toBeVisible();
    await expect(page.getByText('This process is not available.')).toBeVisible();
    await expect(byTestId(page, 'step-include-remove')).toBeVisible();
    await expect(byTestId(page, 'step-include-change')).toHaveCount(0);
    await expect(byTestId(page, 'step-include-open')).toHaveCount(0);
  });
});

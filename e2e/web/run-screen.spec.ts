import { expect, test } from '@playwright/test';

import {
  addNamedProcessFromLibrary,
  addStep,
  byTestId,
  createNamedProcess,
} from './helpers';

test.describe('run screen', () => {
  test('Start again confirms clear, Cancel keeps checks', async ({ page }) => {
    await createNamedProcess(page, 'Camera kit');
    await addStep(page, 'Charge batteries');
    await byTestId(page, 'process-run').click();

    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await expect(byTestId(page, 'run-progress')).toHaveText('0 of 1');
    await expect(byTestId(page, 'run-start-again')).toHaveCount(0);

    await run.getByRole('checkbox', { name: 'Charge batteries' }).click();
    await expect(byTestId(page, 'run-progress')).toHaveText('1 of 1');
    await expect(byTestId(page, 'run-done')).toBeVisible();
    await expect(byTestId(page, 'run-start-again')).toBeVisible();
    await expect(byTestId(page, 'run-start-again-confirm-copy')).toHaveCount(0);
    await expect(byTestId(page, 'run-start-again-cancel')).toHaveCount(0);

    await byTestId(page, 'run-start-again').click();
    await expect(byTestId(page, 'run-start-again-confirm-copy')).toContainText(
      'Start again? Checks on this run will be cleared.',
    );
    await expect(byTestId(page, 'run-start-again-cancel')).toBeVisible();

    await byTestId(page, 'run-start-again-cancel').click();
    await expect(byTestId(page, 'run-start-again-confirm-copy')).toHaveCount(0);
    await expect(byTestId(page, 'run-start-again-cancel')).toHaveCount(0);
    await expect(byTestId(page, 'run-progress')).toHaveText('1 of 1');
    await expect(byTestId(page, 'run-done')).toBeVisible();
    await expect(byTestId(page, 'run-start-again')).toBeVisible();

    await byTestId(page, 'run-start-again').click();
    await expect(byTestId(page, 'run-start-again-confirm-copy')).toBeVisible();
    await byTestId(page, 'run-start-again').click();

    await expect(byTestId(page, 'run-progress')).toHaveText('0 of 1');
    await expect(byTestId(page, 'run-done')).toHaveCount(0);
    await expect(byTestId(page, 'run-start-again')).toHaveCount(0);
    await expect(byTestId(page, 'run-start-again-confirm-copy')).toHaveCount(0);
  });

  test('Resume label restores existing checks on an in-progress run', async ({ page }) => {
    await createNamedProcess(page, 'Pack-out');
    await addStep(page, 'Lock the case');
    await expect(byTestId(page, 'process-run')).toContainText('Run');

    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await run.getByRole('checkbox', { name: 'Lock the case' }).click();
    await expect(byTestId(page, 'run-progress')).toHaveText('1 of 1');

    await page.goBack();
    await expect(byTestId(page, 'process-screen')).toBeVisible();
    await expect(byTestId(page, 'process-run')).toContainText('Resume');

    await byTestId(page, 'process-run').click();
    await expect(byTestId(page, 'run-screen')).toBeVisible();
    await expect(byTestId(page, 'run-progress')).toHaveText('1 of 1');
    await expect(byTestId(page, 'run-done')).toBeVisible();
    await expect(byTestId(page, 'run-start-again')).toBeVisible();
  });

  test('run-empty shows empty copy and no progress when there are no steps', async ({ page }) => {
    await createNamedProcess(page, 'Blank slate');
    await byTestId(page, 'process-run').click();

    await expect(byTestId(page, 'run-screen')).toBeVisible();
    await expect(byTestId(page, 'run-empty')).toContainText('Nothing to check yet');
    await expect(byTestId(page, 'run-progress')).toHaveCount(0);
  });

  test('deleted include renders Not available and does not complete the parent', async ({
    page,
  }) => {
    await createNamedProcess(page, 'Gear checklist');
    await addStep(page, 'Rain jacket');
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await addNamedProcessFromLibrary(page, 'Day hike');
    await addStep(page, 'Pack gear');
    await byTestId(page, 'process-dismiss-keyboard').click();
    await byTestId(page, 'step-include').click();
    await expect(byTestId(page, 'include-picker')).toBeVisible();
    await page
      .locator('[data-testid^="include-picker-row-"]')
      .filter({ hasText: 'Gear checklist' })
      .click();
    await expect(byTestId(page, 'step-include-open')).toBeVisible();

    // Delete the child from the library to avoid stacked process screens.
    await page.goBack();
    await expect(byTestId(page, 'library-screen')).toBeVisible();
    await page.getByText('Gear checklist', { exact: true }).click();
    await expect(byTestId(page, 'process-title')).toHaveValue('Gear checklist');
    await byTestId(page, 'process-delete').scrollIntoViewIfNeeded();
    await byTestId(page, 'process-delete').click();
    await byTestId(page, 'process-delete-confirm').click();
    await expect(byTestId(page, 'library-screen')).toBeVisible();

    await page.getByText('Day hike', { exact: true }).click();
    await expect(byTestId(page, 'process-title')).toHaveValue('Day hike');
    await expect(page.getByText('This process is not available.')).toBeVisible();
    await expect(page.getByText('Includes Gear checklist')).toHaveCount(0);

    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await expect(byTestId(page, 'run-progress')).toHaveText('0 of 1');
    await expect(run.getByRole('checkbox', { name: 'Pack gear' })).toBeVisible();
    await expect(page.locator('[data-testid^="run-include-unavailable-"]')).toHaveText(
      'Not available',
    );
    await expect(run.getByRole('checkbox', { name: 'Rain jacket' })).toHaveCount(0);
    await expect(byTestId(page, 'run-done')).toHaveCount(0);

    // Explicit check on the unavailable include step can complete; children cannot.
    await run.getByRole('checkbox', { name: 'Pack gear' }).click();
    await expect(byTestId(page, 'run-progress')).toHaveText('1 of 1');
    await expect(byTestId(page, 'run-done')).toBeVisible();
  });
});

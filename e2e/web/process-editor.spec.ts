import { expect, test } from '@playwright/test';

import {
  addStep,
  byTestId,
  createNamedProcess,
  reopenProcess,
  stepIdForBody,
  typeInto,
} from './helpers';

test.describe('process editor interactions', () => {
  test('kind switcher persists; optional drops on heading; heading has no include', async ({
    page,
  }) => {
    await createNamedProcess(page, 'Kind switch');
    await addStep(page, 'Wipe plate');
    const stepId = await stepIdForBody(page, 'Wipe plate');

    await byTestId(page, `step-optional-${stepId}`).click();
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveText('Optional');
    await expect(byTestId(page, 'step-include')).toBeVisible();

    await byTestId(page, `step-kind-${stepId}-heading`).click();
    // Heading: no optional toggle, no include control.
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveCount(0);
    await expect(byTestId(page, 'step-include')).toHaveCount(0);

    await reopenProcess(page, 'Kind switch');
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveCount(0);
    await expect(byTestId(page, 'step-include')).toHaveCount(0);

    await byTestId(page, `step-kind-${stepId}-note`).click();
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveCount(0);
    await expect(byTestId(page, 'step-include')).toHaveCount(0);

    await reopenProcess(page, 'Kind switch');
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveCount(0);
    await expect(byTestId(page, 'step-include')).toHaveCount(0);

    await byTestId(page, `step-kind-${stepId}-action`).click();
    // Optional was cleared when leaving action for heading.
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveText('Required');
    await expect(byTestId(page, 'step-include')).toBeVisible();

    await byTestId(page, `step-kind-${stepId}-heading`).click();
    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await expect(run.getByText('Wipe plate', { exact: true })).toBeVisible();
    await expect(run.getByRole('checkbox', { name: 'Wipe plate' })).toHaveCount(0);
  });

  test('optional toggle persists and shows Optional on the run screen', async ({ page }) => {
    await createNamedProcess(page, 'Optional pack');
    await addStep(page, 'Spare socks');
    const stepId = await stepIdForBody(page, 'Spare socks');

    await byTestId(page, `step-optional-${stepId}`).click();
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveText('Optional');

    await reopenProcess(page, 'Optional pack');
    await expect(byTestId(page, `step-optional-${stepId}`)).toHaveText('Optional');

    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await expect(run.getByText('Optional', { exact: true })).toBeVisible();
  });

  test('step notes persist on blur and appear on the run screen', async ({ page }) => {
    await createNamedProcess(page, 'Notes pack');
    await addStep(page, 'Charge batteries');
    const stepId = await stepIdForBody(page, 'Charge batteries');

    await typeInto(page, `step-notes-${stepId}`, 'Use the USB-C brick');
    await reopenProcess(page, 'Notes pack');
    await expect(byTestId(page, `step-notes-${stepId}`)).toHaveValue('Use the USB-C brick');

    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await expect(run.getByText('Use the USB-C brick')).toBeVisible();
  });

  test('valid https link persists on run; invalid scheme shows normalizeUrl error', async ({
    page,
  }) => {
    await createNamedProcess(page, 'Link pack');
    await addStep(page, 'Read manual');
    const stepId = await stepIdForBody(page, 'Read manual');

    await typeInto(page, `step-url-${stepId}`, 'ftp://files.example/manual');
    await expect(byTestId(page, 'process-error')).toHaveText(
      'Link must start with http:// or https://.',
    );

    await typeInto(page, `step-url-${stepId}`, 'https://example.com/manual');
    await expect(byTestId(page, 'process-error')).toHaveCount(0);
    await reopenProcess(page, 'Link pack');
    await expect(byTestId(page, `step-url-${stepId}`)).toHaveValue('https://example.com/manual');

    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    await expect(run.getByText('https://example.com/manual')).toBeVisible();
  });

  test('remove deletes a step from the list', async ({ page }) => {
    await createNamedProcess(page, 'Remove pack');
    await addStep(page, 'Keep me');
    await addStep(page, 'Drop me');
    const dropId = await stepIdForBody(page, 'Drop me');

    await byTestId(page, `step-remove-${dropId}`).click();
    await expect(page.locator(`[data-testid="step-body-${dropId}"]`)).toHaveCount(0);
    await expect(page.locator('[data-testid^="step-body-"][value="Keep me"]')).toBeVisible();
    await expect(page.locator('[data-testid^="step-body-"][value="Drop me"]')).toHaveCount(0);

    await reopenProcess(page, 'Remove pack');
    await expect(page.locator('[data-testid^="step-body-"]')).toHaveCount(1);
    await expect(page.locator('[data-testid^="step-body-"][value="Keep me"]')).toBeVisible();
  });

  test('up/down reorder changes order and survives reopen', async ({ page }) => {
    await createNamedProcess(page, 'Reorder pack');
    await addStep(page, 'First');
    await addStep(page, 'Second');
    const firstId = await stepIdForBody(page, 'First');
    const secondId = await stepIdForBody(page, 'Second');

    const bodies = () => page.locator('[data-testid^="step-body-"]');
    await expect(bodies().nth(0)).toHaveValue('First');
    await expect(bodies().nth(1)).toHaveValue('Second');

    await byTestId(page, `step-up-${secondId}`).click();
    await expect(bodies().nth(0)).toHaveValue('Second');
    await expect(bodies().nth(1)).toHaveValue('First');

    await byTestId(page, `step-down-${secondId}`).click();
    await expect(bodies().nth(0)).toHaveValue('First');
    await expect(bodies().nth(1)).toHaveValue('Second');

    await byTestId(page, `step-down-${firstId}`).click();
    await expect(bodies().nth(0)).toHaveValue('Second');
    await expect(bodies().nth(1)).toHaveValue('First');

    await reopenProcess(page, 'Reorder pack');
    await expect(bodies().nth(0)).toHaveValue('Second');
    await expect(bodies().nth(1)).toHaveValue('First');
  });
});

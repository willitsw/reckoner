import { expect, test } from '@playwright/test';

import {
  addStep,
  attachImageViaChooser,
  byTestId,
  createNamedProcess,
  drainE2EUploads,
  setE2EOnline,
} from './helpers';

async function stepIdForBody(page: import('@playwright/test').Page, body: string) {
  const field = page.locator(`[data-testid^="step-body-"][value="${body}"]`);
  await expect(field).toBeVisible();
  const testId = await field.getAttribute('data-testid');
  if (!testId?.startsWith('step-body-')) {
    throw new Error(`Expected step-body-* test id for "${body}", got ${testId}`);
  }
  return testId.slice('step-body-'.length);
}

test.describe('pending upload indicators', () => {
  test('offline capture shows pending on editor and run; drain uploads; strips stay scoped', async ({
    page,
  }) => {
    await createNamedProcess(page, 'Pending kit');
    await addStep(page, 'Pack stove');
    await addStep(page, 'Pack fuel');

    const stoveId = await stepIdForBody(page, 'Pack stove');
    const fuelId = await stepIdForBody(page, 'Pack fuel');

    // Composition-root seam: force offline so enqueue + drain leave jobs pending.
    await setE2EOnline(page, false);

    await attachImageViaChooser(page, 'process-attach-image');
    await expect(page.locator('[data-testid^="media-row-pending-"]')).toHaveCount(1);
    await expect(
      byTestId(page, 'process-media').locator('[data-testid^="media-pending-"]'),
    ).toHaveCount(1);
    await expect(
      byTestId(page, 'process-media').locator('[data-testid^="media-thumb-pending-"]'),
    ).toHaveCount(1);

    await attachImageViaChooser(page, `step-attach-image-${stoveId}`);
    await expect(
      byTestId(page, `step-media-${stoveId}`).locator('[data-testid^="media-row-pending-"]'),
    ).toHaveCount(1);
    await expect(
      byTestId(page, `step-media-${stoveId}`).locator('[data-testid^="media-pending-"]'),
    ).toHaveCount(1);

    // Pending for stove must not leak into the fuel step strip.
    await expect(
      byTestId(page, `step-media-${fuelId}`).locator('[data-testid^="media-row-pending-"]'),
    ).toHaveCount(0);
    // Process-level pending stays on the process strip only.
    await expect(
      byTestId(page, 'process-media').locator('[data-testid^="media-row-pending-"]'),
    ).toHaveCount(1);
    await expect(
      byTestId(page, `step-media-${stoveId}`).locator('[data-testid^="media-row-pending-"]'),
    ).toHaveCount(1);

    await byTestId(page, 'process-run').click();
    await expect(byTestId(page, 'run-screen')).toBeVisible();
    await expect(
      byTestId(page, 'run-process-media').locator('[data-testid^="media-pending-"]'),
    ).toHaveCount(1);
    await expect(
      byTestId(page, 'run-process-media').locator('[data-testid^="media-row-pending-"]'),
    ).toHaveCount(1);

    const stoveRunStrip = page.locator(`[data-testid^="run-step-media-"]`).filter({
      has: page.locator('[data-testid^="media-pending-"]'),
    });
    await expect(stoveRunStrip).toHaveCount(1);
    await expect(stoveRunStrip.locator('[data-testid^="media-pending-"]')).toHaveCount(1);

    // Fuel step has no pending media strip content.
    await expect(byTestId(page, 'run-screen').getByText('Pack fuel')).toBeVisible();
    const fuelCheck = byTestId(page, 'run-screen').getByRole('checkbox', { name: 'Pack fuel' });
    await expect(fuelCheck).toBeVisible();

    await setE2EOnline(page, true);
    const drain = await drainE2EUploads(page);
    expect(drain.uploaded).toBe(2);
    expect(drain.deferred).toBe(0);

    // Remount run + editor so pending React state refreshes from the queue/media ports.
    await page.goBack();
    await expect(byTestId(page, 'process-screen')).toBeVisible();
    await byTestId(page, 'process-run').click();
    await expect(byTestId(page, 'run-screen')).toBeVisible();

    await expect(page.locator('[data-testid^="media-row-pending-"]')).toHaveCount(0);
    await expect(page.locator('[data-testid^="media-pending-"]')).toHaveCount(0);
    await expect(
      byTestId(page, 'run-process-media').locator('[data-testid^="media-uploaded-"]'),
    ).toHaveCount(1);
    await expect(
      page.locator(`[data-testid^="run-step-media-"] [data-testid^="media-uploaded-"]`),
    ).toHaveCount(1);

    await page.goBack();
    await expect(byTestId(page, 'process-screen')).toBeVisible();
    await expect(page.locator('[data-testid^="media-row-pending-"]')).toHaveCount(0);
    await expect(
      byTestId(page, 'process-media').locator('[data-testid^="media-uploaded-"]'),
    ).toHaveCount(1);
    await expect(
      byTestId(page, `step-media-${stoveId}`).locator('[data-testid^="media-uploaded-"]'),
    ).toHaveCount(1);
    await expect(
      byTestId(page, `step-media-${fuelId}`).locator('[data-testid^="media-uploaded-"]'),
    ).toHaveCount(0);
  });
});

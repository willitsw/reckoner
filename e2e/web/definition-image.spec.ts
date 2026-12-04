import { expect, test } from '@playwright/test';

import {
  addStep,
  attachImageViaChooser,
  byTestId,
  createNamedProcess,
  typeInto,
} from './helpers';

test.describe('definition image attach', () => {
  test('attach, caption, cover, run, and soft-delete on web', async ({ page }) => {
    await createNamedProcess(page, 'Trail map');
    await addStep(page, 'Check contour lines');
    await byTestId(page, 'process-dismiss-keyboard').click();

    await expect(byTestId(page, 'process-attach-image')).toBeVisible();
    await expect(byTestId(page, 'process-camera-image')).toHaveCount(0);

    // Approach: Playwright filechooser → expo-image-picker web file input
    // (data-testid="file-input"). No pick-image.ts seam required.
    await attachImageViaChooser(page, 'process-attach-image');

    const process = byTestId(page, 'process-screen');
    const mediaRow = process.locator('[data-testid^="media-row-media_"]');
    await expect(mediaRow).toBeVisible();
    const assetId = (await mediaRow.getAttribute('data-testid'))!.replace('media-row-', '');
    await expect(process.getByTestId(`media-thumb-${assetId}`)).toBeVisible();
    await expect(process.getByTestId(`media-uploaded-${assetId}`)).toBeAttached();

    await typeInto(page, `media-caption-${assetId}`, 'Ridge overlook');
    await expect(process.getByTestId(`media-caption-${assetId}`)).toHaveValue('Ridge overlook');

    await byTestId(page, 'process-run').click();
    const run = byTestId(page, 'run-screen');
    await expect(run).toBeVisible();
    // Expo Router can keep the process screen mounted underneath — scope to run.
    await expect(run.getByTestId('run-process-media')).toBeVisible();
    await expect(run.getByTestId(`media-thumb-${assetId}`)).toBeVisible();
    await expect(run.getByTestId('run-process-media').getByText('Ridge overlook')).toBeVisible();
    await expect(run.getByTestId('run-process-cover')).toHaveCount(0);

    await page.goBack();
    await expect(process).toBeVisible();
    await expect(process.getByTestId(`media-cover-${assetId}`)).toHaveText('Set cover');
    await process.getByTestId(`media-cover-${assetId}`).click();
    await expect(process.getByTestId(`media-cover-${assetId}`)).toHaveText('Cover');

    await byTestId(page, 'process-run').click();
    await expect(run.getByTestId('run-process-cover')).toBeVisible();
    await expect(
      run.getByTestId('run-process-cover').getByTestId(`media-thumb-${assetId}`),
    ).toBeVisible();
    // Cover-only view omits caption; non-cover strip is empty when the only image is cover.
    await expect(run.getByTestId('run-process-media')).toHaveCount(0);

    await page.goBack();
    await expect(process).toBeVisible();
    await process.getByTestId(`media-remove-${assetId}`).click();
    await expect(process.getByTestId(`media-row-${assetId}`)).toHaveCount(0);
    await expect(process.getByTestId('process-media').getByText('Optional photos')).toBeVisible();

    await byTestId(page, 'process-run').click();
    await expect(run).toBeVisible();
    await expect(run.getByTestId('run-process-cover')).toHaveCount(0);
    await expect(run.getByTestId('run-process-media')).toHaveCount(0);
  });
});

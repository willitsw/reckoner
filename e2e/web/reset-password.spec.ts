import { expect, test } from '@playwright/test';

import { byTestId, typeInto } from './helpers';

test.describe('reset-password screen', () => {
  test('without a session shows invalid/expired and returns to sign-in', async ({ page }) => {
    await page.goto('/reset-password');
    await expect(byTestId(page, 'reset-password-screen')).toBeVisible();
    await expect(byTestId(page, 'reset-password-invalid')).toContainText(
      'invalid or expired',
    );

    await byTestId(page, 'reset-password-back').click();
    await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
  });

  test('with a recovery session: mismatch error then successful submit', async ({ page }) => {
    // Memory auth adopts a recovery session from type=recovery (see auth adapter).
    await page.goto('/reset-password?type=recovery');
    await expect(byTestId(page, 'reset-password-screen')).toBeVisible();
    await expect(byTestId(page, 'reset-password-password')).toBeVisible();
    await expect(byTestId(page, 'reset-password-submit')).toHaveText('Update password');

    await typeInto(page, 'reset-password-password', 'new-secret');
    await typeInto(page, 'reset-password-confirm', 'different-secret');
    await byTestId(page, 'reset-password-submit').click();
    await expect(byTestId(page, 'reset-password-error')).toHaveText('Passwords do not match.');

    await typeInto(page, 'reset-password-confirm', 'new-secret');
    await byTestId(page, 'reset-password-submit').click();
    await expect(byTestId(page, 'library-screen')).toBeVisible();
  });
});

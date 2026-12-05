import { expect, type Page, test } from '@playwright/test';

import { byTestId, signIn, typeInto } from './helpers';

/** Keep in sync with `src/domain/display-name.ts`. */
const DISPLAY_NAME_MAX_LENGTH = 80;

const SIGN_IN_PASSWORD = 'secret-password';

async function openAccount(page: Page) {
  await signIn(page);
  await byTestId(page, 'tab-account').click();
  await expect(byTestId(page, 'account-screen')).toBeVisible();
}

test.describe('account screen', () => {
  test('plan, member since, and user id populate; Face ID is unavailable on web', async ({
    page,
  }) => {
    await openAccount(page);

    await expect(byTestId(page, 'account-email')).toContainText('e2e@example.com');
    await expect(byTestId(page, 'account-plan')).toContainText('Free');
    await expect(byTestId(page, 'account-member-since')).toBeVisible();
    await expect(byTestId(page, 'account-user-id')).toContainText('local-dev-user');

    await expect(byTestId(page, 'account-lock-copy')).toHaveText(
      'Biometrics unavailable on this device/platform.',
    );
    await expect(byTestId(page, 'account-lock-toggle')).toHaveCount(0);
  });

  test('display name save, clear, too-long error, and Save only when dirty', async ({ page }) => {
    await openAccount(page);

    await expect(byTestId(page, 'account-name-save')).toHaveCount(0);

    await typeInto(page, 'account-name', '  Ada Lovelace  ');
    await expect(byTestId(page, 'account-name-save')).toBeVisible();
    await byTestId(page, 'account-name-save').click();
    await expect(byTestId(page, 'account-name-save')).toHaveCount(0);
    await expect(byTestId(page, 'account-name')).toHaveValue('Ada Lovelace');

    // Persist across leaving and returning to the tab.
    await byTestId(page, 'tab-library').click();
    await expect(byTestId(page, 'library-screen')).toBeVisible();
    await byTestId(page, 'tab-account').click();
    await expect(byTestId(page, 'account-name')).toHaveValue('Ada Lovelace');
    await expect(byTestId(page, 'account-name-save')).toHaveCount(0);

    await typeInto(page, 'account-name', '   ');
    await byTestId(page, 'account-name-save').click();
    await expect(byTestId(page, 'account-name')).toHaveValue('');
    await expect(byTestId(page, 'account-name-save')).toHaveCount(0);

    await typeInto(page, 'account-name', 'Ada');
    await byTestId(page, 'account-name-save').click();
    await expect(byTestId(page, 'account-name')).toHaveValue('Ada');

    await typeInto(page, 'account-name', 'a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1));
    await byTestId(page, 'account-name-save').click();
    await expect(byTestId(page, 'account-name-error')).toContainText('80 characters or fewer');
    await expect(byTestId(page, 'account-name')).toHaveValue(
      'a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1),
    );

    // Previous saved name is kept after reload / re-focus.
    await byTestId(page, 'tab-library').click();
    await byTestId(page, 'tab-account').click();
    await expect(byTestId(page, 'account-name')).toHaveValue('Ada');
    await expect(byTestId(page, 'account-name-error')).toHaveCount(0);
  });

  test('password mismatch, wrong current password, and successful update', async ({ page }) => {
    await openAccount(page);

    await typeInto(page, 'account-password-current', SIGN_IN_PASSWORD);
    await typeInto(page, 'account-password-next', 'next-secret');
    await typeInto(page, 'account-password-confirm', 'different-secret');
    await byTestId(page, 'account-password-submit').click();
    await expect(byTestId(page, 'account-password-error')).toHaveText('Passwords do not match.');

    await typeInto(page, 'account-password-current', 'wrong-password');
    await typeInto(page, 'account-password-next', 'next-secret');
    await typeInto(page, 'account-password-confirm', 'next-secret');
    await byTestId(page, 'account-password-submit').click();
    await expect(byTestId(page, 'account-password-error')).toContainText(
      'does not match this account',
    );

    await typeInto(page, 'account-password-current', SIGN_IN_PASSWORD);
    await typeInto(page, 'account-password-next', 'next-secret');
    await typeInto(page, 'account-password-confirm', 'next-secret');
    await byTestId(page, 'account-password-submit').click();
    await expect(byTestId(page, 'account-password-notice')).toHaveText('Password updated.');
    await expect(byTestId(page, 'account-password-current')).toHaveValue('');
    await expect(byTestId(page, 'account-password-next')).toHaveValue('');
    await expect(byTestId(page, 'account-password-confirm')).toHaveValue('');
    await expect(byTestId(page, 'account-password-error')).toHaveCount(0);
  });

  test('delete account reveals confirm, Keep backs out, confirm signs out', async ({ page }) => {
    await openAccount(page);

    await byTestId(page, 'account-delete').scrollIntoViewIfNeeded();
    await byTestId(page, 'account-delete').click();
    await expect(byTestId(page, 'account-delete-password')).toBeVisible();
    await expect(byTestId(page, 'account-delete-confirm')).toBeVisible();
    await expect(byTestId(page, 'account-delete-keep')).toBeVisible();

    await typeInto(page, 'account-delete-password', 'temp');
    await byTestId(page, 'account-delete-keep').click();
    await expect(byTestId(page, 'account-delete')).toBeVisible();
    await expect(byTestId(page, 'account-delete-password')).toHaveCount(0);

    await byTestId(page, 'account-delete').click();
    await expect(byTestId(page, 'account-delete-password')).toHaveValue('');
    await typeInto(page, 'account-delete-password', SIGN_IN_PASSWORD);
    await byTestId(page, 'account-delete-confirm').click();
    await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
  });
});

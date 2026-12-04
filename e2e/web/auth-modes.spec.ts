import { expect, test } from '@playwright/test';

import { byTestId, typeInto } from './helpers';

/**
 * Sign-up and forgot-password modes on the sign-in screen (memory auth).
 * The confirm-email sign-up branch is unreachable with the memory adapter
 * (always returns signed-in); covered by Supabase adapter tests instead.
 */
test.describe('sign-in modes', () => {
  test('switch-mode label flips between sign-in and sign-up', async ({ page }) => {
    await page.goto('/');
    await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
    await expect(byTestId(page, 'sign-in-switch-mode')).toHaveText('Need an account? Sign up');

    await byTestId(page, 'sign-in-switch-mode').click();
    await expect(byTestId(page, 'sign-in-switch-mode')).toHaveText('Have an account? Sign in');
    await expect(byTestId(page, 'sign-in-submit')).toHaveText('Create account');

    await byTestId(page, 'sign-in-switch-mode').click();
    await expect(byTestId(page, 'sign-in-switch-mode')).toHaveText('Need an account? Sign up');
    await expect(byTestId(page, 'sign-in-submit')).toHaveText('Sign in');
  });

  test('sign-up submits and lands signed in', async ({ page }) => {
    await page.goto('/');
    await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
    await byTestId(page, 'sign-in-switch-mode').click();
    await expect(byTestId(page, 'sign-in-submit')).toHaveText('Create account');

    await typeInto(page, 'sign-in-email', 'new-user@example.com');
    await typeInto(page, 'sign-in-password', 'fresh-password');
    await byTestId(page, 'sign-in-submit').click();

    await expect(byTestId(page, 'library-screen')).toBeVisible();
  });

  test('forgot password hides the password field and shows a non-revealing notice', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
    await expect(byTestId(page, 'sign-in-password')).toBeVisible();

    await byTestId(page, 'sign-in-forgot').click();
    await expect(byTestId(page, 'sign-in-password')).toHaveCount(0);
    await expect(byTestId(page, 'sign-in-submit')).toHaveText('Send reset link');
    await expect(byTestId(page, 'sign-in-switch-mode')).toHaveText('Back to sign in');

    await typeInto(page, 'sign-in-email', 'anyone@example.com');
    await byTestId(page, 'sign-in-submit').click();
    await expect(byTestId(page, 'sign-in-notice')).toHaveText(
      'If an account exists for that email, we sent a reset link.',
    );

    await byTestId(page, 'sign-in-switch-mode').click();
    await expect(byTestId(page, 'sign-in-password')).toBeVisible();
    await expect(byTestId(page, 'sign-in-submit')).toHaveText('Sign in');
    await expect(byTestId(page, 'sign-in-notice')).toHaveCount(0);
  });
});

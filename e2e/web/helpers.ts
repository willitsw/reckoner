import path from 'node:path';

import { expect, type Page } from '@playwright/test';

/** React Native Web maps `testID` → `data-testid`. */
export function byTestId(page: Page, id: string) {
  return page.getByTestId(id);
}

/** Mirrors `ReckonerE2EOnlineSeam` from `src/di/e2e-online-seam.ts` (no src import in e2e/). */
type E2ESeedSharedTemplateInput = {
  id?: string;
  category:
    | 'photography'
    | 'cycling'
    | '3d_printing'
    | 'camping'
    | 'makers'
    | 'other'
    | 'unknown';
  slug: string;
  attributionName: string;
  title: string;
  notes?: string;
  hasNestedInclude?: boolean;
  processes?: Array<{
    key: string;
    title: string;
    notes: string;
    steps: Array<{
      body: string;
      kind: 'action' | 'heading' | 'note';
      optional: boolean;
      notes: string;
      url: string | null;
      position: string;
      childKey: string | null;
    }>;
  }>;
};

type E2EOnlineSeam = {
  setOnline: (online: boolean | null) => void;
  drainUploads: () => Promise<{ uploaded: number; failed: number; deferred: number }>;
  seedSharedTemplate: (input: E2ESeedSharedTemplateInput) => {
    id: string;
    slug: string;
    category: string;
    title: string;
  };
};

type WindowWithE2E = Window & { __reckonerE2E?: E2EOnlineSeam };

async function e2eSeam(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean((window as WindowWithE2E).__reckonerE2E));
}

/** Seed a published public template snapshot through the composition-root seam. */
export async function seedE2ESharedTemplate(page: Page, input: E2ESeedSharedTemplateInput) {
  await e2eSeam(page);
  return page.evaluate((seed) => {
    const seam = (window as WindowWithE2E).__reckonerE2E;
    if (!seam) throw new Error('E2E online seam missing (EXPO_PUBLIC_E2E=1?)');
    return seam.seedSharedTemplate(seed);
  }, input);
}

/** Toggle the composition-root online override (null clears the override). */
export async function setE2EOnline(page: Page, online: boolean | null) {
  await e2eSeam(page);
  await page.evaluate((value) => {
    const seam = (window as WindowWithE2E).__reckonerE2E;
    if (!seam) throw new Error('E2E online seam missing (EXPO_PUBLIC_E2E=1?)');
    seam.setOnline(value);
  }, online);
}

/** Drain the in-memory upload queue through the composition-root seam. */
export async function drainE2EUploads(page: Page) {
  await e2eSeam(page);
  return page.evaluate(async () => {
    const seam = (window as WindowWithE2E).__reckonerE2E;
    if (!seam) throw new Error('E2E online seam missing (EXPO_PUBLIC_E2E=1?)');
    return seam.drainUploads();
  });
}

const pendingUploadFixture = path.join(__dirname, 'fixtures', 'pending-upload.png');

/** Click an Add image control and feed a local PNG through the file chooser. */
export async function attachImageViaChooser(page: Page, attachTestId: string) {
  const chooserPromise = page.waitForEvent('filechooser');
  await byTestId(page, attachTestId).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(pendingUploadFixture);
}

/**
 * Set text on an RN Web TextInput so React state updates.
 * Plain Playwright fill/type often changes the DOM only; controlled RN inputs
 * then revert on the next render (e.g. after a reload following "Add step").
 */
export async function typeInto(page: Page, testId: string, value: string) {
  const field = byTestId(page, testId);
  await field.waitFor({ state: 'visible' });
  await field.click();
  await field.evaluate((el, next) => {
    const input = el as HTMLInputElement | HTMLTextAreaElement;
    const prototype =
      input instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
    const previous = input.value;
    descriptor?.set?.call(input, next);
    // React's value tracker skips events when previous === next.
    const tracker = (
      input as HTMLInputElement & {
        _valueTracker?: { setValue: (v: string) => void };
      }
    )._valueTracker;
    tracker?.setValue(previous);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await expect(field).toHaveValue(value);
  await field.evaluate((el) => (el as HTMLInputElement).blur());
  // Allow onBlur persistence to settle (memory adapter is fast; give React a turn).
  await page.waitForTimeout(150);
}

export async function signIn(
  page: Page,
  email = 'e2e@example.com',
  password = 'secret-password',
) {
  await page.goto('/');
  await expect(byTestId(page, 'sign-in-screen')).toBeVisible();
  await typeInto(page, 'sign-in-email', email);
  await typeInto(page, 'sign-in-password', password);
  await byTestId(page, 'sign-in-submit').click();
  await expect(byTestId(page, 'library-screen')).toBeVisible();
}

/** Sign in, create a process, and set its title. Leaves you on the process screen. */
export async function createNamedProcess(page: Page, title: string) {
  await signIn(page);
  await expect(byTestId(page, 'library-empty')).toBeVisible();
  await addNamedProcessFromLibrary(page, title);
}

/** From the library screen, create a process and set its title. Leaves you on the process screen. */
export async function addNamedProcessFromLibrary(page: Page, title: string) {
  await expect(byTestId(page, 'library-screen')).toBeVisible();
  await byTestId(page, 'library-new-process').click();
  await expect(byTestId(page, 'process-screen')).toBeVisible();
  await typeInto(page, 'process-title', title);
  await expect(byTestId(page, 'process-title')).toHaveValue(title);
}

/** Add a step on the process screen. Leaves you on the process screen. */
export async function addStep(page: Page, body: string) {
  await typeInto(page, 'process-new-step', body);
  await byTestId(page, 'process-add-step').click();
  await expect(page.locator(`[data-testid^="step-body-"][value="${body}"]`)).toBeVisible();
}

/** Open the include picker on the current process step and pick a candidate by title. */
export async function includeProcessByTitle(page: Page, title: string) {
  await byTestId(page, 'process-dismiss-keyboard').click();
  await byTestId(page, 'step-include').click();
  await expect(byTestId(page, 'include-picker')).toBeVisible();
  await page
    .locator('[data-testid^="include-picker-row-"]')
    .filter({ hasText: title })
    .click();
  await expect(byTestId(page, 'step-include-open')).toBeVisible();
  await expect(page.getByText(`Includes ${title}`)).toBeVisible();
}

/** Resolve the step id for a body field currently on the process screen. */
export async function stepIdForBody(page: Page, body: string) {
  const field = page.locator(`[data-testid^="step-body-"][value="${body}"]`);
  await expect(field).toBeVisible();
  const testId = await field.getAttribute('data-testid');
  if (!testId?.startsWith('step-body-')) {
    throw new Error(`Expected step-body test id for "${body}", got ${testId}`);
  }
  return testId.slice('step-body-'.length);
}

/** Leave the process screen and reopen it from the library by title. */
export async function reopenProcess(page: Page, title: string) {
  await page.goBack();
  await expect(byTestId(page, 'library-screen')).toBeVisible();
  await page.getByText(title, { exact: true }).click();
  await expect(byTestId(page, 'process-screen')).toBeVisible();
}

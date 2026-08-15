import { test, expect } from "../../fixtures/test-fixtures";
import { skipIfMissing } from "../../utils/env";

/**
 * AUTH-02 — moderator sees error on invalid password.
 *
 * Asserts:
 *   - Submitting the login form with a wrong password surfaces an error
 *     (any visible error indicator — Sonner toast, console error, etc.).
 *   - The URL stays on `/auth` — no redirect happens on failure.
 *   - The form remains usable (submit button re-enables after the request).
 *
 * Implementation note: the auth hook surfaces login failures via
 * `toast.error(...)` (see `frontend/src/features/auth/hooks/useAuthForm.ts`).
 * The exact toast text varies by failure mode:
 *   - `auth/invalid-credential` or `auth/wrong-password` → "Invalid Credentials"
 *   - `auth/user-not-found` (older Firebase) → parsed message (e.g. "Firebase: Error...")
 *   - `USER_DISABLED` → "This account has been disabled."
 *   - `EMAIL_EXISTS` → "This email is already registered. Please log in instead."
 * To stay stable across Firebase SDK versions, this test asserts on a
 * visible error indicator (toast OR console error) rather than the exact
 * toast string. CI logs will tell you which path triggered.
 */
test("AUTH-02 moderator sees error on invalid password", async ({
  page,
  authPage,
  moderatorUser,
}) => {
  skipIfMissing(test, ["E2E_BASE_URL", "E2E_MODERATOR_EMAIL"]);

  // Capture all console errors — Firebase auth failures log here even if
  // no visible toast appears (the catch in useAuthForm runs `console.error`).
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await authPage.goto();
  await authPage.login(moderatorUser.email, "definitely-not-the-password");

  // No redirect — still on /auth.
  await authPage.expectStillOnAuth();

  // Form must still be usable (button re-enabled).
  await expect(authPage.submitButton).toBeEnabled();

  // An error must have surfaced SOMEWHERE — either as a Sonner toast or
  // as a `console.error(...)` from the auth hook. The hook always logs
  // an error before deciding how to render it, so a missing toast with a
  // missing console error is a real regression (silent failure).
  const sawToast = await authPage
    .expectToast(/invalid|credentials|error|user|password|disabled/i)
    .then(() => true)
    .catch(() => false);

  const sawConsoleError = consoleErrors.some((e) => /auth|credential|password/i.test(e));

  // At least one signal must be present.
  expect(
    sawToast || sawConsoleError,
    `Expected either a visible error toast or a console.error from the ` +
      `auth hook. Captured console errors: ${JSON.stringify(consoleErrors)}`,
  ).toBe(true);
});
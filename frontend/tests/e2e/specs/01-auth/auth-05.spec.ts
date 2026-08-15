import { test, expect } from "../../fixtures/test-fixtures";
import { skipIfMissing } from "../../utils/env";

/**
 * AUTH-05 — session persists across page reload.
 *
 * The auth store is persisted via `zustand/middleware/persist` with
 * key `auth-storage` (localStorage). The Firebase ID token is stored
 * under `firebase-auth-token` and is automatically refreshed by the
 * `onAuthStateChanged` listener on app boot.
 *
 * Asserts:
 *   - After logging in, the user is on `/home`.
 *   - After a full page reload, the user is still authenticated (we did
 *     not get bounced back to `/auth`) and the user-menu is still shown.
 *   - The session is the same user (audit menu visibility is unchanged).
 */
test("AUTH-05 session persists across page reload", async ({
  page,
  loginAsModerator,
  homePage,
}) => {
  skipIfMissing(test, [
    "E2E_BASE_URL",
    "E2E_MODERATOR_EMAIL",
    "E2E_MODERATOR_PASSWORD",
  ]);

  await loginAsModerator();
  await homePage.expectLoaded();

  // Full reload — Playwright's `reload()` waits for the `load` event.
  await page.reload();

  // After reload, the home page should still be the destination.
  await homePage.expectLoaded();
  await expect(page).toHaveURL(/\/home(\?|\/|$)/);

  // And the user is still a moderator (audit menu still visible).
  await homePage.expectAuditMenuVisible();
});
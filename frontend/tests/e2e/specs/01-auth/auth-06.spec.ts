import { test, expect } from "../../fixtures/test-fixtures";
import { skipIfMissing } from "../../utils/env";

/**
 * AUTH-06 — logout clears session.
 *
 * The logout flow is:
 *   1. Click the user-menu trigger (header avatar).
 *   2. Click "Logout" — this opens a Radix AlertDialog confirmation.
 *   3. Click the "Logout" `AlertDialogAction` — only then does
 *      `signOut(auth)`, `clearUser()` and the navigate-to-`/auth` happen.
 *
 * Asserts:
 *   - After the logout confirmation, the URL is `/auth`.
 *   - Navigating to `/home` while logged-out redirects back to `/auth`.
 *   - localStorage is cleared of the auth-store keys
 *     (`auth-storage`, `firebase-auth-token`, `user-email`, etc.).
 */
test("AUTH-06 logout clears session", async ({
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

  await homePage.logout();

  // The auth store navigates to /auth post-logout.
  await expect(page).toHaveURL(/\/auth\/?$/);

  // localStorage should be cleaned of the persisted auth blobs.
  const leftover = await page.evaluate(() => ({
    authStorage: localStorage.getItem("auth-storage"),
    firebaseToken: localStorage.getItem("firebase-auth-token"),
    userEmail: localStorage.getItem("user-email"),
  }));
  expect(leftover.authStorage).toBeNull();
  expect(leftover.firebaseToken).toBeNull();
  expect(leftover.userEmail).toBeNull();

  // Direct-nav to /home while logged-out must bounce us back to /auth.
  await page.goto("/home");
  await expect(page).toHaveURL(/\/auth\/?$/);
});
import { test, expect } from "../../fixtures/test-fixtures";
import { skipIfMissing } from "../../utils/env";

/**
 * AUTH-01 — moderator can log in with valid credentials.
 *
 * Asserts:
 *   - After login, the URL is `/home` (moderators are not pae_experts or
 *     coordinators, so the home route does not auto-redirect away).
 *   - The home page is loaded (header user-menu trigger is visible).
 *   - The audit menu item is visible in the user dropdown — confirms the
 *     session belongs to a moderator (or another admin-tier role).
 */
test("AUTH-01 moderator can log in with valid credentials", async ({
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

  // Moderator lands on /home. The route component shows <PlaygroundPage />
  // only after `useGetCurrentUser` resolves; assert the menu first.
  await homePage.expectLoaded();
  await expect(page).toHaveURL(/\/home(\?|\/|$)/);

  // Role-based check: moderator (and admin/tester/gate_keeper/auditor) sees
  // "View Audit" in the user dropdown. Experts do not.
  await homePage.expectAuditMenuVisible();
});
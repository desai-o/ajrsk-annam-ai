import { test, expect } from "../../fixtures/test-fixtures";
import { skipIfMissing } from "../../utils/env";

/**
 * AUTH-03 — expert can log in with valid credentials.
 *
 * Asserts:
 *   - After login, the URL is `/home` (experts are not pae_experts or
 *     coordinators, so the home route does not auto-redirect away).
 *   - The PlayGround header is loaded (user-menu trigger is visible).
 *   - The "View Audit" menu item is NOT visible — confirms the session
 *     belongs to an expert (or another role that is NOT in the
 *     admin/moderator/tester/gate_keeper/auditor allowlist).
 */
test("AUTH-03 expert can log in with valid credentials", async ({
  page,
  loginAsExpert,
  homePage,
}) => {
  skipIfMissing(test, [
    "E2E_BASE_URL",
    "E2E_EXPERT_EMAIL",
    "E2E_EXPERT_PASSWORD",
  ]);

  await loginAsExpert();

  await homePage.expectLoaded();
  await expect(page).toHaveURL(/\/home(\?|\/|$)/);

  // Experts don't get the "View Audit" shortcut.
  await homePage.expectAuditMenuHidden();
});
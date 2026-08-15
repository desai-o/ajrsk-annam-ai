import { test } from "../../fixtures/test-fixtures";
import { skipIfMissing } from "../../utils/env";

/**
 * AUTH-04 — expert cannot access moderator-only routes.
 *
 * Implementation note: the Reviewer System enforces role-based access in
 * two places:
 *   1. The user-dropdown menu hides the "View Audit" shortcut for any
 *      role outside {admin, moderator, tester, gate_keeper, auditor}
 *      (see `frontend/src/components/atoms/user-profile-actions.tsx`).
 *   2. The /audit route handler (and the corresponding backend endpoints)
 *      returns a 403 for non-admin/non-moderator users.
 *
 * This test exercises (1) — the client-side menu gate — because it is
 * deterministic, runs without backend mocks, and matches the actual
 * intended UX (the expert is never given the option to navigate to the
 * privileged page in the first place). The server-side 403 check is
 * covered by Layer 2 of the Stable Test Suite
 * (`ai/tests/api/contracts/backend_audit.py`).
 *
 * Future enhancement: add a second `test()` that direct-navigates to
 * `/audit` and asserts the page renders an error / 403 instead of the
 * audit table once the backend test endpoints (`/api/test/seed-queue`)
 * can stub the data.
 */
test("AUTH-04 expert cannot access moderator-only routes", async ({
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

  // The "View Audit" dropdown item is the entry point to the moderator-only
  // `/audit` route — it must not be reachable for an expert.
  await homePage.expectAuditMenuHidden();
});
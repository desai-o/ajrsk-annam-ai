import { optionalEnv } from "./env";

/**
 * Roles recognised by the Reviewer System. Kept in sync with
 * `frontend/src/lib/roles.ts` (USER_ROLES).
 */
export type ReviewerRole = "moderator" | "expert" | "admin" | "tester" | "pae_expert";

export interface TestUser {
  email: string;
  password: string;
  role: ReviewerRole;
}

/**
 * Returns the test user with the given role, reading from env vars.
 *
 * IMPORTANT: This does NOT throw when env vars are missing — it returns
 * a stub with empty `email` and `password`. The corresponding test must
 * call `skipIfMissing(test, [...])` at the top of its body so Playwright
 * marks the test as skipped (yellow dot) instead of failing.
 *
 * Why not throw? Because the fixtures are constructed lazily by the
 * Playwright test runner BEFORE the test body runs, so a thrown error
 * here would surface as a failure rather than a clean skip.
 */
function buildUser(role: "moderator" | "expert"): TestUser {
  const prefix = role === "moderator" ? "E2E_MODERATOR" : "E2E_EXPERT";
  return {
    email: optionalEnv(`${prefix}_EMAIL` as const) ?? "",
    password: optionalEnv(`${prefix}_PASSWORD` as const) ?? "",
    role,
  };
}

/** Return the moderator test user. Requires `E2E_MODERATOR_{EMAIL,PASSWORD}`
 *  to be set in `frontend/tests/e2e/.env.e2e` or the env directly. */
export const moderator = (): TestUser => buildUser("moderator");

/** Return the expert test user. Requires `E2E_EXPERT_{EMAIL,PASSWORD}`. */
export const expert = (): TestUser => buildUser("expert");

/** Optional API token for the future `/api/test/*` endpoints (§8 of info.md). */
export const apiToken = (): string | undefined => optionalEnv("E2E_API_TOKEN");

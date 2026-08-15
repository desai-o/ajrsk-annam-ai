/**
 * Centralised env-var validation for the E2E suite.
 *
 * Tests should call {@link requireEnv} or {@link skipIfMissing} at the top
 * of their `test()` body — Playwright's `test.skip()` makes missing creds
 * a clean yellow dot in CI rather than a red failure.
 *
 * Why a module instead of `process.env.X` everywhere:
 *   1. One place to document each variable.
 *   2. The build-time default for `E2E_BASE_URL` matches `playwright.config.ts`,
 *      so a missing `E2E_BASE_URL` is never a hard error.
 *   3. Tests fail-fast on typos (e.g. `E2E_MODERATOR_MAIL`) rather than
 *      mysteriously logging in as the wrong user.
 */

export const DEFAULT_BASE_URL = "https://desk-staging.vicharanashala.ai";

export type EnvVar =
  | "E2E_BASE_URL"
  | "E2E_MODERATOR_EMAIL"
  | "E2E_MODERATOR_PASSWORD"
  | "E2E_EXPERT_EMAIL"
  | "E2E_EXPERT_PASSWORD"
  | "E2E_API_TOKEN";

export function envOrDefault(name: EnvVar, fallback: string): string {
  const v = process.env[name];
  return v && v.length > 0 ? v : fallback;
}

/** Return the value of `name` or `undefined` if unset / empty. */
export function optionalEnv(name: EnvVar): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

/**
 * Return the value of `name`. If the env var is missing AND we are running
 * against a non-localhost target, throw — staging / production should never
 * run with missing credentials. Local dev targets are allowed to skip.
 */
export function requireEnv(name: EnvVar): string {
  const v = process.env[name];
  if (v && v.length > 0) return v;
  const base = process.env.E2E_BASE_URL ?? DEFAULT_BASE_URL;
  if (base.startsWith("http://localhost")) {
    return ""; // local dev — caller will skip the test if it relies on auth
  }
  throw new Error(
    `[e2e] Required env var ${name} is not set. ` +
      `Copy frontend/tests/e2e/.env.e2e.example to frontend/tests/e2e/.env.e2e ` +
      `and fill in the credentials, or export them in your shell.`,
  );
}

/**
 * Skip the current Playwright test if any of the given env vars are missing.
 *
 * Usage inside a `test()` body:
 *   skipIfMissing(test, ["E2E_MODERATOR_EMAIL", "E2E_MODERATOR_PASSWORD"]);
 *
 * The reason is logged once so CI output clearly shows *why* tests skipped.
 */
export function skipIfMissing(
  test: { skip: (cond: boolean, reason: string) => void },
  required: readonly EnvVar[],
): void {
  const missing = required.filter(
    (n) => !(process.env[n] && (process.env[n] ?? "").length > 0),
  );
  if (missing.length === 0) return;
  test.skip(
    true,
    `Missing env vars: ${missing.join(", ")}. ` +
      `Set them in frontend/tests/e2e/.env.e2e or CI secrets to run this test.`,
  );
}
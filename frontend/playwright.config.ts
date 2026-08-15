import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config for the Reviewer System E2E suite (§7 of info.md).
 *
 * Defaults to staging; override with E2E_BASE_URL to point at any
 * Reviewer System deployment (production, local dev, PR preview, ...).
 *
 * Run:
 *   pnpm test:e2e              # headless, parallel, default project
 *   pnpm test:e2e:headed       # headed (visible browser)
 *   pnpm test:e2e:ui           # Playwright Inspector UI
 *   pnpm test:e2e:report       # open the HTML report from the last run
 *   pnpm test:e2e --spec=auth  # single suite
 */
const baseURL = process.env.E2E_BASE_URL ?? "https://desk-staging.vicharanashala.ai";

export default defineConfig({
  testDir: "./tests/e2e/specs",
  // Suite-level fixtures live in `tests/e2e/fixtures/test-fixtures.ts` and
  // are picked up automatically via the import graph (no config entry needed).
  // If you ever need a per-file fixture, use `import { test } from "..."`
  // inside the spec file.

  // One Playwright worker per shard in CI; locally serial on a single box.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,

  // Reporter: GitHub-aware when in CI, list-style otherwise.
  reporter: process.env.CI
    ? [
        ["blob", { outputDir: "blob-report" }],
        ["github"],
        ["html", { open: "never" }],
      ]
    : [["list"], ["html", { open: "never" }]],

  timeout: 30_000,
  expect: { timeout: 5_000 },

  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
    // Staging Firebase tokens can outlive a fresh storage state — keep each
    // test in its own clean context so a stale session can't bleed across.
    storageState: undefined,
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  // Spin up the Vite dev server if we're pointed at localhost.
  webServer: baseURL.startsWith("http://localhost")
    ? {
        command: "pnpm dev",
        cwd: ".",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        stdout: "pipe",
        stderr: "pipe",
      }
    : undefined,
});
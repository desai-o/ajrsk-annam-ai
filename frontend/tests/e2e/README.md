# Reviewer System E2E Tests (Playwright)

End-to-end coverage for the **Reviewer System** (`desk.vicharanashala.ai`),
exercising the actual UI in a real Chromium browser. Built per the
`info.md` design doc at the worktree root.

> **Status:** §7.1 (Auth & session — 6 tests) is implemented and committed
> on `feat/reviewer-e2e-pipeline`. Subsequent sections (7.2 — 7.10)
> land in follow-on PRs.

---

## Layout

```
tests/e2e/
├── fixtures/
│   └── test-fixtures.ts        # extends `test` with page-object fixtures
├── pages/
│   ├── auth.page.ts            # login form POM
│   ├── home.page.ts            # post-login Playground POM
│   └── shared/
│       └── selectors.ts        # all data-testid constants — single source of truth
├── specs/
│   └── 01-auth/                # §7.1 — 6 tests
│       ├── auth-01.spec.ts     # moderator login happy path
│       ├── auth-02.spec.ts     # moderator invalid password → toast
│       ├── auth-03.spec.ts     # expert login happy path
│       ├── auth-04.spec.ts     # expert cannot see moderator-only menu
│       ├── auth-05.spec.ts     # session persists across reload
│       └── auth-06.spec.ts     # logout clears session + redirects
├── utils/
│   ├── env.ts                  # E2E_* env validation + skip helper
│   └── user-factory.ts         # moderator() / expert() credential resolvers
└── .env.e2e.example            # credential template (copy to .env.e2e)
```

---

## Local run

```bash
# 1. Install Playwright + Chromium (one-time)
cd frontend
pnpm add -D @playwright/test
pnpm exec playwright install --with-deps chromium

# 2. Copy the env template and fill in staging credentials from 1Password
cp tests/e2e/.env.e2e.example tests/e2e/.env.e2e
$EDITOR tests/e2e/.env.e2e

# 3. Run the suite (headless)
pnpm test:e2e

# Or just §7.1
pnpm test:e2e specs/01-auth

# Headed (visible browser) for debugging
pnpm test:e2e:headed

# Playwright Inspector (step-by-step)
pnpm test:e2e:ui

# Open the last HTML report
pnpm test:e2e:report
```

> `playwright.config.ts` auto-starts `pnpm dev` when `E2E_BASE_URL` starts
> with `http://localhost`; otherwise it expects the target (staging /
> preview / production) to be up.

---

## Against a PR preview

```bash
E2E_BASE_URL=https://pr-1234.desk.vicharanashala.ai \
E2E_MODERATOR_EMAIL=moderator.staging@annam.ai \
E2E_MODERATOR_PASSWORD=... \
E2E_EXPERT_EMAIL=expert.staging@annam.ai \
E2E_EXPERT_PASSWORD=... \
  pnpm test:e2e
```

---

## Skipping behaviour

Every §7.1 test calls `shouldSkipForMissingCreds([...])` and calls
`test.skip(gate.skip, gate.reason)` when the relevant env vars are
missing. Locally without credentials you get a yellow dot (skipped), not
a red failure.

In CI, missing credentials are a hard build failure: the Playwright
config does not auto-skip when `process.env.CI === "true"` (see
`playwright.config.ts`).

---

## Adding a new test

1. Add any new `data-testid` to the component AND to `selectors.ts` in
   the same PR — keep the contract atomic.
2. Extend an existing POM or add a new one under `pages/`.
3. Drop the spec into the matching `specs/NN-section/` directory.
4. If the test needs credentials, gate with `shouldSkipForMissingCreds`.
5. Run `pnpm test:e2e:ui` to develop the test interactively.

---

## Conventions

- One `data-testid` per **interaction target** — never per visual style.
- POMs return `Locator`s, never Playwright `Page` objects (except the
  constructor) — keeps tests from depending on the test runner.
- Assertions live on POMs as `expect*` methods, never inline
  `expect(page.locator(...))` calls — keeps selector changes local.
- Every `test()` title matches the test ID from §7 of `info.md` —
  e.g. `test("AUTH-01 moderator can log in with valid credentials", ...)`.
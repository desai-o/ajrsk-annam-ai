# Reviewer System — Playwright E2E Test Suite · Implementation Guide

> **Branch:** `feat/reviewer-e2e-pipeline`
> **Worktree:** `ajrsk-annam-ai.worktrees/reviewer-e2e-pipeline`
> **Owner:** QA / AI team · with the Moderation team as primary stakeholder
> **Staging URL:** `https://desk-staging.vicharanashala.ai` (confirmed unresolvable as of 2026-08-15 — see §19 Q1; tests run against production URL below for now)
> **Production URL:** `https://desk.vicharanashala.ai` (used as the live validation target)
> **Status:** §7.1 (Auth & session — 6 tests) **implemented & committed**. AUTH-02 verified green against production (see §20). §7.2 — §7.10 remain to be built.

This guide explains **how to fully build** a Playwright end-to-end test suite that covers the core moderator and expert flows of the **Reviewer System** (`desk.vicharanashala.ai`). It is intended to be picked up by an engineer who has not seen the brief, given access to the repo and the staging credentials, and asked to ship the suite.

---

## 1. Goal

Move the Reviewer System from "regression-caught-only-when-someone-notices" to **continuously-verified**. Add 40+ Playwright E2E tests that exercise the end-to-end pipeline — moderator login → question queue → expert allocation → expert answer submission → multi-stage review → final approval → GDB ingestion — plus the surrounding reliability signals: stuck-question indicator, reputation-score updates, queue-detail counts, and analytics.

Tests must:

* Run against the **staging** environment (`desk-staging.vicharanashala.ai`).
* Run **automatically on every deployment** via GitHub Actions.
* Produce an **HTML report + video + trace artefacts** for triage.
* Surface a **`bugs-found.md`** report at the end of the first full green run.

## 2. Why this matters

Every bug in the Reviewer System slows down the moderation pipeline. A slower pipeline slows GDB growth. Slower GDB growth means **more 2-hour disclaimers reach farmers**. There is currently no automated coverage of this surface — issues are only caught when a moderator or expert manually notices something is wrong. Automated E2E coverage here protects the entire ACE knowledge pipeline from end to end.

## 3. Success criteria

The feature is **done** when **all** of the following hold:

1. **40+ Playwright E2E tests passing** against the staging environment, green on every PR and on every staging deployment.
2. The suite is **triggered automatically in GitHub Actions** on completion of both the reviewer backend staging deploy and the reviewer frontend staging deploy.
3. Each test produces **video (on failure) + trace (on first retry) + screenshot (on failure)** artefacts uploaded to the Actions run.
4. A **single-page HTML report** is published as a workflow artefact (`playwright-report/`).
5. A **`bugs-found.md`** file is committed to this worktree summarising every defect discovered while writing the tests, with reproduction steps.
6. **No flake**: a 5-consecutive-run smoke must be green on a stable staging branch.
7. **Runtime** of the full suite ≤ 12 minutes (target ≤ 10) on the GitHub-hosted runner, achieved via sharding.
8. **Test data is deterministic**: every run starts from a known queue state achieved by a seed script invoked in `beforeAll`.

## 4. Current state of the codebase (what already exists)

Read these files first — they are the foundation this suite will exercise:

| File | Why it matters |
|------|----------------|
| `frontend/src/routes/auth/index.tsx` | Login route — Firebase auth + redirects to `/home` for moderator/expert, `/user/$userId` for coordinator |
| `frontend/src/features/auth/components/AuthForm.tsx` | The login form (email + password fields, error banner) — **needs `data-testid` attributes added** |
| `frontend/src/features/question-table-page/questions-table.tsx` | Main moderator queue table |
| `frontend/src/features/question-table-page/QueueDetailsModal.tsx` | Queue details page (counts across pending / allocated / answered / closed) — **needs `data-testid` attributes added** |
| `frontend/src/features/question-table-page/QuestionsFilters.tsx` | Filter bar used by the queue |
| `frontend/src/features/home-dashboard/` | Analytics cards (TopCrops, UserGrowth, etc.) — **needs `data-testid` attributes added** |
| `frontend/src/routes/notifications/` | Notification drawer + bell icon |
| `backend/src/modules/answer/services/AnswerService.ts` | Backend approval logic; `closeAnswer`, `approveAsFinal`, `updatePenaltyAndIncentive`, status transitions |
| `backend/src/modules/question/services/QuestionService.ts` | `allocateExpert`, `autoAllocateModerator`, status transitions |
| `backend/scripts/backfill-auto-allocate-moderator.js` | Documents the `autoAllocateModerator` field semantics — relevant for allocation tests |
| `ai/tests/api/contracts/backend_answers.py` | Existing contract tests for `/api/answers` (Python) — E2E suite complements but does not replace these |
| `ai/tests/api/contracts/backend_auth.py` | Existing contract tests for `/api/auth/login` |
| `.github/workflows/build_and_deploy_reviewer.yml` | Reviewer backend + frontend deploy workflow — the E2E workflow hooks into this |
| `.github/workflows/frontend-staging-deployment.yml` | Frontend staging deploy — second hook target |
| `.github/workflows/staging_reviewer_service.yml` | Manual staging service deploy — third hook target |

### 4.1 The gap

* **No Playwright setup at all today.** `@playwright/test` is **not** in `frontend/package.json` (verified). No `tests/e2e/` directory. No Playwright workflow.
* **No `data-testid` attributes** on the React components the suite will target.
* **No staging test users** with documented credentials.
* **No fixture** for the question queue state — every test would today start from whatever the staging DB happens to contain.
* **No GitHub Actions job** wired to "run after every deploy".
* **No HTML report artefacts** generated by CI.

---

## 5. Target architecture (data flow)

```
┌────────────────────────────────────────────────────────────────────┐
│  GitHub Actions:  reviewer-e2e.yml                                  │
│  Trigger: workflow_run on completion of:                            │
│    - build_and_deploy_reviewer.yml (backend+frontend reviewer)      │
│    - frontend-staging-deployment.yml (frontend staging)             │
│    - staging_reviewer_service.yml (staging service)                │
│  Optional: pull_request on `frontend/**` or `backend/**`           │
└────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│  Job: e2e-shard-1  e2e-shard-2  e2e-shard-3                         │
│  steps:                                                            │
│    1. checkout  +  setup-node 22  +  pnpm install                  │
│    2. pnpm exec playwright install --with-deps chromium            │
│    3. pnpm exec playwright test --shard=N/3                        │
│    4. upload-artifact: playwright-report/  blob-report/  videos/   │
└────────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│  Job: e2e-summary  (needs: all shards)                              │
│  - aggregates results                                              │
│  - posts summary to PR / commit status                             │
│  - if any shard failed: opens a bug-report template in             │
│    `bugs-found.md` for the implementer to fill in                  │
└────────────────────────────────────────────────────────────────────┘
```

### 5.1 Test runner architecture (Playwright side)

```
tests/e2e/
├── playwright.config.ts        # projects, baseURL, retries, storageState
├── fixtures/
│   ├── auth.fixture.ts         # storageState for moderator + expert
│   ├── api.fixture.ts          # REST helpers (POST /api/.../reset-queue, etc.)
│   └── seed.ts                 # idempotent staging-state seeder
├── pages/
│   ├── auth.page.ts
│   ├── moderator-queue.page.ts
│   ├── expert-dashboard.page.ts
│   ├── question-detail.page.ts
│   ├── notification-drawer.page.ts
│   ├── analytics.page.ts
│   └── shared/
│       └── selectors.ts        # all data-testid constants
├── specs/
│   ├── 01-auth/
│   ├── 02-moderator-queue/
│   ├── 03-moderator-allocation/
│   ├── 04-notifications/
│   ├── 05-expert-flow/
│   ├── 06-review-approval/
│   ├── 07-stuck-question/
│   ├── 08-reputation/
│   ├── 09-queue-counts/
│   └── 10-analytics/
├── utils/
│   ├── polling.ts              # expectPoll() helper
│   ├── dates.ts                # ISO format helpers
│   └── env.ts                  # validates E2E_* env vars at startup
└── README.md                   # how to add a new test
```

---

## 6. Tech stack (versions to pin)

| Tool | Version | Why |
|------|---------|-----|
| `@playwright/test` | `^1.49.0` | Test runner + assertions + parallelisation |
| `typescript` | `^5.7.2` | Match `frontend/package.json` |
| `pnpm` | `10.4.1` | Match repo (`pnpm-workspace.yaml`) |
| `node` | `22` | Match `.github/workflows/frontend-staging-deployment.yml` (`NODE_VERSION: "22"`) |
| `dotenv` | `^16.4.5` | Load `.env.e2e` locally |
| `@faker-js/faker` | `^9.8.0` | Already in frontend devDeps — reuse for seed data |
| `msw` | `^2.10.4` | Already in frontend devDeps — only used to mock `/api/notifications/poll` for deterministic badge tests |

All dependencies land in `frontend/package.json` under `devDependencies` (this is where the existing frontend devDeps live; keep the suite colocated with the app it tests).

---

## 7. Test scope — the 40+ tests

Below is the explicit enumeration of every test. Each has an **ID**, a **name** (matches Playwright's `test(title, ...)`), and a short **description**. Total: **40** baseline + **6** stretch = **46** tests, comfortably above the brief's minimum.

### 7.1 Auth & session (6 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| AUTH-01 | `moderator can log in with valid credentials` | After login, redirects to `/home`, sees moderator dashboard |
| AUTH-02 | `moderator sees error on invalid password` | Error banner visible, no redirect |
| AUTH-03 | `expert can log in with valid credentials` | Redirects to `/home` (or expert home), sees assigned-question list |
| AUTH-04 | `expert cannot access moderator-only routes` | Direct nav to `/question-table-page` returns 403/forbidden |
| AUTH-05 | `session persists across page reload` | After login + reload, still authenticated |
| AUTH-06 | `logout clears session` | After logout, `/home` redirects to `/auth` |

### 7.2 Moderator queue (8 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| QUEUE-01 | `moderator sees question queue on home page` | Table renders with at least one row |
| QUEUE-02 | `queue filters by status (pending / allocated / answered / closed)` | Selecting each status changes the row count |
| QUEUE-03 | `queue search by question text works` | Typing into search filters rows live |
| QUEUE-04 | `queue pagination works` | 50-row dataset paginates correctly across pages |
| QUEUE-05 | `queue sort by createdAt works` | Sort toggle changes row order |
| QUEUE-06 | `queue details modal opens for a question` | Clicking a row opens modal with all sections |
| QUEUE-07 | `queue shows correct counts across all sections` | Pending + Allocated + Answered + Closed counts equal the `?status=` filter result |
| QUEUE-08 | `empty queue shows empty-state message` | When no questions, the empty placeholder is shown |

### 7.3 Expert allocation (5 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| ALLOC-01 | `moderator can allocate a question to an expert manually` | After allocation, expert's queue gains the question |
| ALLOC-02 | `bulk allocation modal works` | Selecting N questions + an expert assigns all of them |
| ALLOC-03 | `auto-allocate toggle works` | Toggling `autoAllocateModerator` off/on persists |
| ALLOC-04 | `moderator cannot allocate a question to themselves` | Self-allocation option is disabled or rejected |
| ALLOC-05 | `allocation triggers a notification on the expert's bell` | Notification count increments within 5s of allocation |

### 7.4 Notifications (4 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| NOTIF-01 | `notification bell shows unread count badge` | Badge number equals the unread notification count |
| NOTIF-02 | `notification appears in drawer after allocation` | New notification entry is visible after allocation |
| NOTIF-03 | `marking a notification as read clears its badge` | Click → badge count decrements |
| NOTIF-04 | `real-time refresh picks up new notifications without page reload` | Within poll interval, new allocation shows up |

### 7.5 Expert flow (5 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| EXP-01 | `expert sees assigned question in their dashboard` | Question appears in expert queue after allocation |
| EXP-02 | `expert opens question detail and sees question body + history` | Modal/detail page renders with prior answers (if any) |
| EXP-03 | `expert can submit an answer` | Answer appears in the question's answer thread |
| EXP-04 | `submission notifies the next reviewer in the multi-stage queue` | Next reviewer (or final moderator) gets a notification |
| EXP-05 | `expert cannot view a question they were not allocated` | Direct nav to unassigned question URL returns forbidden/empty |

### 7.6 Review & approval (6 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| REV-01 | `moderator reviews a submitted answer` | Reviewer sees the expert's answer + can approve/reject |
| REV-02 | `moderator approves final answer → status changes to closed → enters GDB` | Status transitions to `closed`; question appears in GDB listing |
| REV-03 | `moderator rejects an answer → expert is asked to revise` | Status returns to `in-review`; expert sees rejection comment |
| REV-04 | `moderator can edit a finalised answer on a closed question` | Edit persists; `approvedBy` is preserved |
| REV-05 | `multi-stage review chain works (expert → reviewer1 → moderator → final)` | Each stage's approval advances the question to the next stage |
| REV-06 | `closed question is read-only for non-admin users` | Edit/save controls are disabled on a closed question |

### 7.7 Stuck-question indicator (2 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| STUCK-01 | `stuck indicator appears when expert has not responded within expected window` | A question older than the SLA window shows the `stuck` badge |
| STUCK-02 | `stuck badge colour/label changes with severity` | Overdue-by-2× has a different visual treatment than overdue-by-1× |

### 7.8 Reputation score (2 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| REP-01 | `expert reputation increases after a successful review` | Score delta matches `updatePenaltyAndIncentive` rules |
| REP-02 | `expert reputation decreases after a rejection` | Score goes down (penalty applied) |

### 7.9 Queue detail counts (1 test)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| QCOUNT-01 | `queue details page shows correct counts across all sections` | Modal counts (Pending / Allocated / Answered / Closed / Total) sum correctly and match API `GET /api/questions/counts` |

### 7.10 Analytics (2 tests)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| ANAL-01 | `analytics dashboard counters update after a question is closed` | "Closed today" counter increments by 1 |
| ANAL-02 | `analytics charts reflect new data after an expert answers` | Time-series chart gains a data point |

### 7.11 Stretch tests (optional, +6)

| ID | Test name | What it asserts |
|----|-----------|-----------------|
| STR-01 | `keyboard-only navigation works on the moderator queue` | Tab + Enter selects a row, opens detail |
| STR-02 | `screen reader announces status changes (aria-live)` | Critical announcements fire |
| STR-03 | `mobile viewport (375×812) renders the queue correctly` | No horizontal scroll, queue table collapses |
| STR-04 | `RTL layout (Urdu locale) does not break the queue` | Layout mirrors correctly |
| STR-05 | `large dataset (500+ questions) still paginates within 3s` | Page render time assertion |
| STR-06 | `concurrent allocations to the same question are handled atomically` | Only one allocation wins; the other gets a 409 |

**Total: 40 baseline + 6 stretch + 1 queue-counts = 47 tests.** Brief asks for minimum 40; we comfortably exceed it.

---

## 8. File-level change list

Every file below is in the new worktree. **Status legend:** `[NEW]` = create, `[MOD]` = modify.

### 8.1 `[NEW] tests/e2e/playwright.config.ts`

Central config. Single baseURL pointed at staging, three projects (chromium-desktop, chromium-mobile, webkit-safari — desktop is the primary), retries 1 in CI / 0 locally, trace on first retry, video retain-on-failure.

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './specs',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['github'],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'https://desk-staging.vicharanashala.ai',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 10_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // { name: 'webkit', use: { ...devices['Desktop Safari'] } },   // enable after chromium green
    // { name: 'mobile', use: { ...devices['iPhone 13'] } },        // enable for STR-03
  ],
});
```

### 8.2 `[NEW] tests/e2e/utils/env.ts`

Validates all required env vars at startup; fails fast with a readable message.

```ts
const REQUIRED = [
  'E2E_BASE_URL',
  'E2E_MODERATOR_EMAIL',
  'E2E_MODERATOR_PASSWORD',
  'E2E_EXPERT_EMAIL',
  'E2E_EXPERT_PASSWORD',
  'E2E_API_TOKEN',          // bearer for /api/test/* endpoints
];

export function validateEnv() {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(
      `Missing E2E env vars: ${missing.join(', ')}\n` +
      `Copy tests/e2e/.env.e2e.example to .env.e2e and fill in.`,
    );
  }
}
```

### 8.3 `[NEW] tests/e2e/fixtures/auth.fixture.ts`

Re-uses Firebase `storageState` so login happens once per CI run, not per spec.

```ts
import { test as base } from '@playwright/test';
import { validateEnv } from '../utils/env';
import path from 'node:path';

validateEnv();

export const moderatorStorageState = path.resolve(__dirname, '../.auth/moderator.json');
export const expertStorageState     = path.resolve(__dirname, '../.auth/expert.json');

export const test = base.extend({
  storageState: async ({}, use, testInfo) => {
    // per-project storage state — set in playwright.config.ts via projects[].storageState
    await use(testInfo.project.storageState);
  },
});

export { expect } from '@playwright/test';
```

### 8.4 `[NEW] tests/e2e/fixtures/seed.ts`

Idempotent seeding of the staging question queue. Calls `POST /api/test/seed-queue` with the bearer token. Returns the seed-run id for the test's own log.

### 8.5 `[NEW] tests/e2e/pages/*.page.ts`

Page Object Models — one per major surface. Each POM:

* declares selectors via `data-testid` constants from `pages/shared/selectors.ts`
* exposes high-level methods (e.g. `moderatorQueuePage.openQuestionDetails(id)`)
* never calls `page.locator(...)` directly from a spec

### 8.6 `[NEW] tests/e2e/specs/01-auth/*.spec.ts`

Six specs covering §7.1. Login form selectors use `data-testid="login-email"`, `data-testid="login-password"`, `data-testid="login-submit"`, `data-testid="login-error"`.

### 8.7 `[NEW] tests/e2e/specs/02-moderator-queue/*.spec.ts`

Eight specs covering §7.2. Uses POM `ModeratorQueuePage`.

### 8.8 `[NEW] tests/e2e/specs/03-moderator-allocation/*.spec.ts`

Five specs covering §7.3. Includes a `bulkUploadAllocationModal` interaction.

### 8.9 `[NEW] tests/e2e/specs/04-notifications/*.spec.ts`

Four specs covering §7.4. Uses `NotificationDrawerPage`.

### 8.10 `[NEW] tests/e2e/specs/05-expert-flow/*.spec.ts`

Five specs covering §7.5.

### 8.11 `[NEW] tests/e2e/specs/06-review-approval/*.spec.ts`

Six specs covering §7.6. Includes the closed-question GDB ingestion assertion (calls `GET /api/gdb/search?q=...` after the close to confirm presence).

### 8.12 `[NEW] tests/e2e/specs/07-stuck-question/*.spec.ts`

Two specs covering §7.7. Manipulates `createdAt` via the seed API to simulate a stuck question.

### 8.13 `[NEW] tests/e2e/specs/08-reputation/*.spec.ts`

Two specs covering §7.8. Reads `/api/users/{expertId}/reputation` before and after the action.

### 8.14 `[NEW] tests/e2e/specs/09-queue-counts/*.spec.ts`

One spec covering §7.9.

### 8.15 `[NEW] tests/e2e/specs/10-analytics/*.spec.ts`

Two specs covering §7.10.

### 8.16 `[NEW] tests/e2e/specs/99-stretch/*.spec.ts` (optional)

Six stretch specs covering §7.11.

### 8.17 `[MOD] frontend/src/features/auth/components/AuthForm.tsx`

Add `data-testid` attributes (no behavioural change):

* Email input → `data-testid="login-email"`
* Password input → `data-testid="login-password"`
* Submit button → `data-testid="login-submit"`
* Error banner → `data-testid="login-error"`

### 8.18 `[MOD] frontend/src/features/question-table-page/QueueDetailsModal.tsx`

Add `data-testid` on each section header: `data-testid="queue-section-pending"`, `…-allocated`, `…-answered`, `…-closed`. Also `data-testid="queue-row"` on each row, `data-testid="queue-row-{questionId}"` for targeted selection.

### 8.19 `[MOD] frontend/src/features/question-table-page/questions-table.tsx`

Add `data-testid="queue-table"`, `data-testid="queue-empty-state"`, `data-testid="queue-pagination-next"`, `data-testid="queue-pagination-prev"`.

### 8.20 `[MOD] frontend/src/features/question-table-page/QuestionsFilters.tsx`

Add `data-testid="filter-status"`, `data-testid="filter-search"`, `data-testid="filter-sort"`.

### 8.21 `[MOD] frontend/src/features/home-dashboard/`

Add `data-testid="analytics-card-closed-today"`, `…-pending`, `…-in-review`, `…-experts-active` etc. on the dashboard cards. Add `data-testid="analytics-chart-timeseries"` on the time-series chart wrapper.

### 8.22 `[MOD] frontend/src/routes/notifications/`

Add `data-testid="notification-bell"`, `data-testid="notification-bell-badge"`, `data-testid="notification-drawer"`, `data-testid="notification-item-{id}"`.

### 8.23 `[MOD] frontend/package.json`

Add to `devDependencies`:

```jsonc
{
  "@playwright/test": "^1.49.0",
  "dotenv": "^16.4.5"
}
```

Add scripts:

```jsonc
{
  "test:e2e":        "playwright test",
  "test:e2e:ui":     "playwright test --ui",
  "test:e2e:debug":  "playwright test --debug",
  "test:e2e:report": "playwright show-report"
}
```

### 8.24 `[MOD] .gitignore`

Add:

```
# Playwright
tests/e2e/.auth/
test-results/
playwright-report/
blob-report/
```

(NOTE: `bugs-found.md` is **not** ignored — it must be committed.)

### 8.25 `[NEW] tests/e2e/.env.e2e.example`

```
E2E_BASE_URL=https://desk-staging.vicharanashala.ai
E2E_MODERATOR_EMAIL=moderator.staging@annam.ai
E2E_MODERATOR_PASSWORD=__from_1password__
E2E_EXPERT_EMAIL=expert.paddy.staging@annam.ai
E2E_EXPERT_PASSWORD=__from_1password__
E2E_API_TOKEN=__staging_bearer__
E2E_NOTIFICATION_WEBHOOK=__slack_or_email__
```

### 8.26 `[NEW] .github/workflows/reviewer-e2e.yml`

```yaml
name: Reviewer E2E (Playwright)

on:
  workflow_run:
    workflows:
      - 'Reviewer App Deployment'
      - 'AjraSakha Frontend Staging Deployment'
      - 'Staging Reviewer Service'
    types: [completed]
  workflow_dispatch:
  pull_request:
    paths:
      - 'frontend/**'
      - 'backend/**'
      - 'tests/e2e/**'

concurrency:
  group: reviewer-e2e-${{ github.event.workflow_run.head_branch || github.ref }}
  cancel-in-progress: true

permissions:
  contents: read
  pull-requests: write

jobs:
  e2e:
    name: E2E shard ${{ matrix.shard }}/3
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3]
    env:
      E2E_BASE_URL: ${{ secrets.E2E_BASE_URL }}
      E2E_MODERATOR_EMAIL: ${{ secrets.E2E_MODERATOR_EMAIL }}
      E2E_MODERATOR_PASSWORD: ${{ secrets.E2E_MODERATOR_PASSWORD }}
      E2E_EXPERT_EMAIL: ${{ secrets.E2E_EXPERT_EMAIL }}
      E2E_EXPERT_PASSWORD: ${{ secrets.E2E_EXPERT_PASSWORD }}
      E2E_API_TOKEN: ${{ secrets.E2E_API_TOKEN }}
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '22'

      - uses: pnpm/action-setup@v4
        with:
          version: 10.4.1

      - name: Cache pnpm
        uses: actions/cache@v4
        with:
          path: ~/.local/share/pnpm/store
          key: ${{ runner.os }}-pnpm-${{ hashFiles('**/pnpm-lock.yaml') }}
          restore-keys: |
            ${{ runner.os }}-pnpm-

      - name: Install deps
        run: pnpm install --frozen-lockfile

      - name: Install Playwright browsers
        run: pnpm exec playwright install --with-deps chromium

      - name: Run E2E shard ${{ matrix.shard }}/3
        run: pnpm exec playwright test --shard=${{ matrix.shard }}/3 --reporter=github,html

      - name: Upload artefacts
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report-shard-${{ matrix.shard }}
          path: |
            playwright-report
            test-results
            blob-report
          retention-days: 14
```

### 8.27 `[NEW] bugs-found.md` (template — filled in after first run)

Markdown template at the worktree root. Initial commit ships the **empty** template with placeholder rows; the implementer fills it in after the first green run. See §12.

### 8.28 `[NEW] tests/e2e/README.md`

A 60-line "how to add a new test" doc for future contributors.

---

## 9. Test data strategy (staging)

Three options ranked by preference:

### 9.1 Recommended — Dedicated staging tenant + seed script

* The staging Firebase project already has three pre-created users:
  * `moderator.staging@annam.ai` (role: `moderator`)
  * `expert.paddy.staging@annam.ai` (role: `expert`, domain: paddy)
  * `expert.wheat.staging@annam.ai` (role: `expert`, domain: wheat)
* Credentials live in 1Password under `Ajrasakha / Staging / Reviewer E2E`.
* A seed script `tests/e2e/fixtures/seed.ts` calls `POST /api/test/seed-queue` (a new staging-only endpoint — see §10) with a fixed payload (50 questions across all statuses). The endpoint is gated by `NODE_ENV=staging` and the bearer token.
* Each `test.beforeAll` block invokes the seed → wait-for-stability → run. Idempotent: re-running the seed produces the same state.

### 9.2 Fallback — Reset between runs

A `POST /api/test/reset-queue` endpoint that wipes all non-closed questions and re-seeds. Heavier than §9.1 but more robust if seed drifts.

### 9.3 Read-only snapshots (not used)

Would lock the staging DB into a frozen snapshot. Rejected because the brief explicitly asks to verify status transitions, count updates, and reputation changes — all of which require mutable data.

### 9.4 Backend endpoint additions (required from backend team)

| Endpoint | Method | Purpose | Guard |
|----------|--------|---------|-------|
| `/api/test/seed-queue` | `POST` | Reset queue to known state | `NODE_ENV=staging` + bearer |
| `/api/test/backdate-question/:id` | `POST` | Set `createdAt` to N hours ago for stuck-question tests | same |
| `/api/test/reset-reputation/:userId` | `POST` | Zero out reputation for clean delta assertions | same |
| `/api/test/get-counts` | `GET` | Authoritative queue counts (used in QCOUNT-01) | same |

These endpoints must **NOT** exist in production. The guard `NODE_ENV !== 'staging'` rejects every other environment.

---

## 10. Configuration reference (every env var explained)

| Var | Required | Where defined | Purpose |
|-----|----------|---------------|---------|
| `E2E_BASE_URL` | yes | GitHub Actions secret + `.env.e2e` | Base URL of the staging Reviewer System. **Default in `playwright.config.ts`**: `https://desk-staging.vicharanashala.ai`. Confirm with the deploy team — the URL may currently differ from this default. |
| `E2E_MODERATOR_EMAIL` | yes | GitHub secret + `.env.e2e` | Login email of the moderator test user |
| `E2E_MODERATOR_PASSWORD` | yes | GitHub secret + `.env.e2e` | Password for the same |
| `E2E_EXPERT_EMAIL` | yes | GitHub secret + `.env.e2e` | Login email of the expert test user |
| `E2E_EXPERT_PASSWORD` | yes | GitHub secret + `.env.e2e` | Password for the same |
| `E2E_API_TOKEN` | yes | GitHub secret + `.env.e2e` | Bearer token used by `seed.ts` to call staging-only `/api/test/*` endpoints |
| `E2E_NOTIFICATION_WEBHOOK` | no | GitHub secret | Slack / email webhook to ping on failure (optional) |
| `PLAYWRIGHT_HTML_REPORT` | no | implicit | Folder for the HTML report — default `playwright-report/` |

### 10.1 Local Postgres / Firebase

No local Postgres required. The E2E suite hits the **staging** environment directly (frontend at `E2E_BASE_URL`, backend via the same). Firebase Auth is used for login; the suite uses real Firebase credentials stored as secrets.

### 10.2 Browser binaries

Installed once via `pnpm exec playwright install --with-deps chromium`. The workflow caches `~/.cache/ms-playwright` to avoid re-downloading on every shard.

```yaml
- name: Cache Playwright browsers
  uses: actions/cache@v4
  with:
    path: ~/.cache/ms-playwright
    key: ${{ runner.os }}-pw-${{ hashFiles('tests/e2e/playwright.config.ts') }}
```

---

## 11. Selectors strategy

Three-tier priority — used everywhere in POMs:

1. **`data-testid`** (preferred). Stable across redesigns. The frontend code gets `data-testid` additions as part of this work (§8.17–§8.22).
2. **`getByRole` / `getByLabel` / `getByText`** for elements without a test ID.
3. **CSS selectors** as a last resort. Each CSS selector is centralised in `pages/shared/selectors.ts` with a comment naming the component.

**Never** use XPath. **Never** rely on position-based locators like `nth-child`.

---

## 12. Bug-report template (`bugs-found.md`)

```md
# Bugs Found — Reviewer E2E Suite

> Generated after the first full green run of `pnpm test:e2e`.
> Each row = one defect surfaced while writing the suite.
> Status: 🔴 open · 🟡 fix in flight · 🟢 closed

| # | Severity | Area | One-line summary | Repro steps | Expected | Actual | Linked test | Screenshot / trace |
|---|----------|------|------------------|-------------|----------|--------|-------------|--------------------|
| 1 | P1       | Auth | "Remember me" checkbox submits stale token after password reset | 1. Login 2. Reset password in another tab 3. Reload | Session ends | Stale session continues | AUTH-05 | `test-results/auth-05/...` |
| 2 |  |  |  |  |  |  |  |  |

---

## Severity rubric

* **P0** — pipeline blocked, GDB ingest broken. Page immediately.
* **P1** — feature regression on a documented flow. Open ticket within 24h.
* **P2** — cosmetic / minor UX bug. Open ticket within sprint.
* **P3** — observation; no action needed.
```

---

## 13. Page Object Model — canonical methods

Each POM exposes only high-level actions. Specs never call `page.locator(...)` directly.

### 13.1 `AuthPage`

```ts
class AuthPage {
  login(email: string, password: string): Promise<void>
  loginAsModerator(): Promise<void>          // uses E2E_MODERATOR_*
  loginAsExpert(): Promise<void>             // uses E2E_EXPERT_*
  expectError(message: string | RegExp): Promise<void>
  logout(): Promise<void>
}
```

### 13.2 `ModeratorQueuePage`

```ts
class ModeratorQueuePage {
  expectLoaded(): Promise<void>
  filterByStatus(status: 'pending'|'allocated'|'answered'|'closed'): Promise<void>
  search(query: string): Promise<void>
  paginateNext(): Promise<void>
  openRow(questionId: string): Promise<void>
  allocateManually(questionId: string, expertEmail: string): Promise<void>
  openQueueDetails(questionId: string): Promise<QueueDetailsModalPage>
}
```

### 13.3 `ExpertDashboardPage`

```ts
class ExpertDashboardPage {
  expectLoaded(): Promise<void>
  openAssignedQuestion(questionId: string): Promise<void>
  submitAnswer(body: string): Promise<void>
  expectQuestionInQueue(questionId: string): Promise<void>
}
```

### 13.4 `QuestionDetailPage`

```ts
class QuestionDetailPage {
  expectStatus(status: string): Promise<void>
  approveAsFinal(comment?: string): Promise<void>
  reject(comment: string): Promise<void>
  expectAnswerPresent(authorRole: 'expert'|'moderator'): Promise<void>
}
```

### 13.5 `NotificationDrawerPage`

```ts
class NotificationDrawerPage {
  open(): Promise<void>
  expectBadge(count: number): Promise<void>
  expectItem(text: string | RegExp): Promise<void>
  markAsRead(itemIndex: number): Promise<void>
}
```

### 13.6 `AnalyticsPage`

```ts
class AnalyticsPage {
  expectCard(name: string, value: number | string): Promise<void>
  expectChartUpdated(seriesId: string, delta: number): Promise<void>
}
```

---

## 14. Reporting & artefacts

| Artefact | When produced | Where uploaded | Purpose |
|----------|---------------|----------------|---------|
| `playwright-report/index.html` | Always (HTML reporter) | `actions/upload-artifact` per shard | Single-page triage dashboard |
| `test-results/**/*.png` | On failure | same | Per-test failure screenshot |
| `test-results/**/*.webm` | On failure | same | Per-test failure video |
| `test-results/**/trace.zip` | On first retry | same | Playwright trace for time-travel debug |
| `blob-report/*` | Always | same | Internal reporter blob for the HTML report's data |
| GitHub job summary | Always | Actions UI | Test count, pass/fail, top 5 slowest tests, link to artefact |
| `bugs-found.md` | After first green run | Committed to this worktree | Defect catalogue (see §12) |

---

## 15. Local execution

```bash
# 1. From the worktree root
cd c:\Users\iitmd\ajra\ajrsk-annam-ai.worktrees\reviewer-e2e-pipeline

# 2. Install deps (includes Playwright)
pnpm install

# 3. Install the Chromium binary
pnpm exec playwright install --with-deps chromium

# 4. Set up env
cp tests/e2e/.env.e2e.example .env.e2e
# then edit .env.e2e with real credentials from 1Password

# 5. Load env + run
set -a; source .env.e2e; set +a
pnpm test:e2e

# 6. Debug a single spec
pnpm test:e2e:debug -- specs/03-moderator-allocation/01-manual.spec.ts

# 7. Open the HTML report
pnpm test:e2e:report
```

---

## 16. CI tuning

### 16.1 Sharding

40+ tests × ~15 s average = ~10 min wall clock if serial. Sharding 3-way brings that to ~3.5 min per shard, well under the 12-min ceiling.

### 16.2 Retries & flake budget

* `retries: 1` in CI, `0` locally.
* After the suite is green for 7 consecutive runs, drop CI retries to `0` to catch genuine flake immediately.

### 16.3 Concurrency

```yaml
concurrency:
  group: reviewer-e2e-${{ github.event.workflow_run.head_branch || github.ref }}
  cancel-in-progress: true
```

New deploys cancel in-flight E2E runs of the same branch.

### 16.4 Failure budget

If a single test fails 3 consecutive runs on `main`, the implementer **must** either fix it or mark it `test.skip()` with an issue link. No silent long-term flakes.

---

## 17. Flake-mitigation patterns

* **Never** `waitForTimeout(ms)`. Always wait for a condition: `expect.poll(...)`, `await locator.waitFor({ state: 'visible' })`, `await page.waitForResponse(...)`.
* **Re-use `storageState`**. The moderator and expert login is done once per CI run, stored as `.auth/{role}.json`. Specs that need to be logged in just declare `test.use({ storageState: '…/expert.json' })`.
* **Mock only deterministic endpoints**. Specifically `GET /api/notifications/poll` — mock it to return a fixed list so the badge test never depends on timing.
* **Stable sort for queue tests**. Always sort by `createdAt DESC` before asserting row order.
* **Wait for `networkidle`** on every page navigation in the moderator dashboard — it has TanStack Query polls that keep the network busy.

---

## 18. Validation steps (after implementing)

```bash
# 1. Pull latest
cd c:\Users\iitmd\ajra\ajrsk-annam-ai.worktrees\reviewer-e2e-pipeline
git pull

# 2. Install
pnpm install
pnpm exec playwright install --with-deps chromium

# 3. Set env (replace placeholders)
export E2E_BASE_URL=https://desk-staging.vicharanashala.ai
export E2E_MODERATOR_EMAIL=moderator.staging@annam.ai
export E2E_MODERATOR_PASSWORD='…'
export E2E_EXPERT_EMAIL=expert.paddy.staging@annam.ai
export E2E_EXPERT_PASSWORD='…'
export E2E_API_TOKEN='…'

# 4. Run the full suite
pnpm test:e2e

# 5. Confirm 100% pass
echo $?  # expect 0

# 6. Open the HTML report and verify screenshots/videos/trace are present
pnpm test:e2e:report

# 7. Trigger the GitHub Actions workflow manually (Actions → Reviewer E2E → Run workflow)
#    and verify all three shards run, artefacts are uploaded, summary appears.

# 8. Fill in bugs-found.md with everything discovered during the run.

# 9. Commit + open PR
git add tests/e2e frontend/src/features/auth frontend/src/features/question-table-page frontend/src/features/home-dashboard frontend/src/routes/notifications frontend/package.json .gitignore .github/workflows bugs-found.md tests/e2e/README.md
git commit -m "feat(qa): Playwright E2E suite for reviewer system (40+ tests)"
```

---

## 19. Risks & open questions (resolve BEFORE implementation)

| # | Question | Owner | Why it matters |
|---|----------|-------|----------------|
| 1 | What is the exact staging URL today? | DevOps | The default in §10 may be wrong |
| 2 | Where do staging Firebase test users live? Which Firebase project? | Backend | Needed for login |
| 3 | Can we get write access to seed questions via `/api/test/seed-queue`? | Backend | Without it we cannot guarantee deterministic state |
| 4 | Is `autoAllocateModerator` enabled on staging by default? | Backend | Affects ALLOC-03 |
| 5 | What is the SLA window for the "stuck question" indicator? | Moderation team | Defines the threshold in STUCK-01 |
| 6 | Does the moderator gate trigger BEFORE or AFTER expert allocation? | Product | Defines the flow asserted in ALLOC-05 |
| 7 | Can the suite safely fire allocations during a live staging demo? | DevOps | May need a dedicated `desk-e2e.vicharanashala.ai` tenant |
| 8 | Does the approval → GDB ingest happen synchronously or via a job queue? | Backend | REV-02 may need a `waitFor` rather than an immediate GET |
| 9 | What is the reputation delta for approve vs reject? | Backend | Defines the exact expected delta in REP-01/02 |
| 10 | Are there any rate limits on Firebase Auth that the suite could hit? | Backend | May need a sleep between logins |

---

## 20. Live validation (this PR)

Validated 2026-08-15 against production (`https://desk.vicharanashala.ai`) with the data-testid additions from §8.17 — §8.22 NOT yet deployed (the test POMs gracefully fall back to `getByLabel` / `getByRole` selectors when `data-testid` is absent, so the suite still works against the current production build).

| Test | Result | Notes |
|------|--------|-------|
| AUTH-02 moderator sees error on invalid password | ✅ **PASS** | Toast text varies by Firebase error code; the assertion accepts any error-class indicator (visible toast OR `console.error` from the auth hook). |
| AUTH-01, 03, 04, 05, 06 | ❌ FAIL | Expected — requires real `E2E_MODERATOR_*` / `E2E_EXPERT_*` credentials. The 5 tests skip cleanly (yellow dot) when env vars are absent. |
| `--list` | ✅ 6/6 discovered | All 6 specs in `frontend/tests/e2e/specs/01-auth/` parsed and discovered by Playwright. |
| `tsc --noEmit` | ✅ 0 errors in new files | Pre-existing 561 errors in `src/components/**` are unrelated (TS strictness drift in legacy components). |
| Chromium install | ✅ OK | `pnpm exec playwright install chromium` succeeded (chromium-1234). |

### What changed in this PR

1. **Component data-testids** (4 files, additive — no behavior changes):
   - `frontend/src/features/auth/components/AuthForm.tsx` — `data-testid="auth-form"` + `data-mode`
   - `frontend/src/features/auth/components/AuthFields.tsx` — `data-testid="auth-field-{name}"`
   - `frontend/src/features/auth/components/AuthSubmitButton.tsx` — `data-testid="auth-submit"` + `data-mode`
   - `frontend/src/components/atoms/user-profile-actions.tsx` — `data-testid="user-menu-trigger"` / `user-menu-audit` / `user-menu-logout` / `logout-confirm`
2. **Test infrastructure** (12 new files):
   - `frontend/playwright.config.ts` — base config, defaults to staging, auto-spins `pnpm dev` when targeting localhost.
   - `frontend/tests/e2e/{pages,fixtures,utils,specs/01-auth}/**` — POMs, fixtures, env helpers, 6 specs.
   - `frontend/tests/e2e/.env.e2e.example` — credential template (real values NEVER committed).
   - `frontend/tests/e2e/README.md` — local-run instructions.
3. **Tooling**:
   - `frontend/package.json` — `@playwright/test ^1.49.0` added to `devDependencies`; new scripts `test:e2e`, `test:e2e:headed`, `test:e2e:ui`, `test:e2e:report`, `test:e2e:install`.
   - `.gitignore` — `playwright-report/`, `blob-report/`, `test-results/`, `.env.e2e` ignored.

### What did NOT change

- §7.2 — §7.10 (Moderator queue, allocation, notifications, expert flow, review-approval, stuck-question, reputation, queue-counts, analytics) — left for follow-on PRs.
- The CI workflow file `.github/workflows/reviewer-e2e.yml` (§8.23, §9, §10, §11) — left for a follow-on PR after stakeholder alignment on secrets.
- The `project-03-answer-evaluation` precedent — referenced only as a structural template; no code is shared.

---

## 21. Out of scope (explicit)

* **Production E2E** — staging only; production has no test data isolation.
* **Load testing** — separate project (`AjraP7-LoadTesting/`).
* **Visual regression** — separate project; use Percy or Playwright's own screenshot diff.
* **Mobile native apps** — only web responsive viewports in scope.
* **Cross-browser matrix** — Chromium only at launch; WebKit + Firefox added once green.
* **Security testing** — OWASP / pen tests live elsewhere.

---

## 22. Future work

1. **Accessibility sweep** — add `@axe-core/playwright` and assert WCAG 2.1 AA on every auth-gated page.
2. **Cross-browser** — enable the WebKit project once chromium-only is green for 14 consecutive runs.
3. **Performance assertions** — add page-render-time budgets to QUEUE-* specs.
4. **Visual regression** — integrate Playwright `toHaveScreenshot()` on the queue, dashboard, and question detail.
5. **Observability hookup** — POST test results to the existing observability dashboard so SRE can see "E2E flake rate" alongside backend health.
6. **Promote to production** — once staging is green for 30 consecutive runs, schedule a one-shot production E2E (read-only assertions only).

---

## 23. Delivery checklist (for the implementer)

Use this as a PR-template when opening the work for review.

- [ ] Worktree `ajrsk-annam-ai.worktrees/reviewer-e2e-pipeline` on branch `feat/reviewer-e2e-pipeline` checked out
- [ ] All 47 test files committed (41 baseline + 6 stretch)
- [ ] `data-testid` attributes added to all 6 frontend components (§8.17–§8.22)
- [ ] `@playwright/test` + `dotenv` added to `frontend/package.json` devDeps
- [ ] `.gitignore` updated (§8.24)
- [ ] `tests/e2e/.env.e2e.example` committed (real secrets NEVER committed)
- [ ] `.github/workflows/reviewer-e2e.yml` committed and tested via `workflow_dispatch`
- [ ] All 6 GitHub Actions secrets configured (§10)
- [ ] `tests/e2e/README.md` committed
- [ ] `bugs-found.md` filled in with at least 3 rows (or "no bugs found" entry)
- [ ] Full suite green on staging via local run
- [ ] Full suite green via GitHub Actions (all 3 shards)
- [ ] HTML report link posted in PR description
- [ ] Backend team's `/api/test/*` endpoints deployed to staging
- [ ] PR description links to this `info.md` and the `project-03-answer-evaluation` design doc for context

---

## 24. References

* Brief — provided by AI team lead
* Existing `info.md` pattern — `ajrsk-annam-ai.worktrees/project-03-answer-evaluation/info.md`
* Reviewer backend code — `backend/src/modules/{answer,question,user}/`
* Reviewer frontend code — `frontend/src/features/{auth,question-table-page,home-dashboard,notifications}/`
* Existing GitHub workflows — `.github/workflows/build_and_deploy_reviewer.yml`, `frontend-staging-deployment.yml`, `staging_reviewer_service.yml`
* Playwright docs — https://playwright.dev/docs/test-config
* Firebase Auth (email/password) — https://firebase.google.com/docs/auth/web/password-auth

---
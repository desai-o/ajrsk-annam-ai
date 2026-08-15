import type { Page, Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import { SEL } from "./shared/selectors";

/**
 * Page Object for the auth route (`/auth`).
 *
 * Locator strategy: semantic `getByLabel` / `getByRole` as the primary
 * selector (works on any deployment), with an `or`-fallback to the
 * `data-testid` attributes added in this PR (work as a faster, more
 * deterministic anchor once the new build is deployed).
 *
 * Covers login + the "Invalid Credentials" failure path. Signup and forgot
 * flows have data-testids in the components but no test coverage yet —
 * add new methods here when those tests land.
 */
export class AuthPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Navigate to `/auth`. Safe to call repeatedly — TanStack router is idempotent. */
  async goto(): Promise<void> {
    await this.page.goto("/auth");
  }

  // ─── Locators ─────────────────────────────────────────────────────────────

  /** Email input — `getByLabel` first (works pre/post data-testid), testid fallback. */
  get emailInput(): Locator {
    return this.page
      .getByLabel(/^email address$/i)
      .or(this.page.getByTestId(SEL.authFieldEmail).locator("input"));
  }

  /** Password input — `getByLabel` first (works pre/post data-testid), testid fallback. */
  get passwordInput(): Locator {
    return this.page
      .getByLabel(/^password$/i)
      .or(this.page.getByTestId(SEL.authFieldPassword).locator("input"));
  }

  /** Submit button — by accessible name (login = "Sign In", signup = "Create Account"). */
  get submitButton(): Locator {
    return this.page
      .getByRole("button", { name: /sign in|create account|please wait/i })
      .or(this.page.getByTestId(SEL.authSubmit));
  }

  /**
   * All currently-visible Sonner toasts. AUTH-02 listens for the
   * "Invalid Credentials" text inside one of these.
   */
  get toasts(): Locator {
    return this.page.locator(SEL.sonnerToast);
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  async fillEmail(email: string): Promise<void> {
    await this.emailInput.fill(email);
  }

  async fillPassword(password: string): Promise<void> {
    await this.passwordInput.fill(password);
  }

  async submit(): Promise<void> {
    await this.submitButton.click();
  }

  async login(email: string, password: string): Promise<void> {
    await this.fillEmail(email);
    await this.fillPassword(password);
    await this.submit();
  }

  // ─── Assertions ───────────────────────────────────────────────────────────

  /** Assert the auth form is on-screen and the submit button is enabled. */
  async expectVisible(): Promise<void> {
    await expect(this.page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
    await expect(this.submitButton).toBeEnabled();
  }

  /** Assert a toast whose text matches `text` is currently visible. */
  async expectToast(text: string | RegExp): Promise<void> {
    await expect(this.toasts.filter({ hasText: text }).first()).toBeVisible({
      timeout: 10_000,
    });
  }

  /** Assert the URL is still `/auth` — used after a failed login attempt. */
  async expectStillOnAuth(): Promise<void> {
    await expect(this.page).toHaveURL(/\/auth\/?$/);
  }
}
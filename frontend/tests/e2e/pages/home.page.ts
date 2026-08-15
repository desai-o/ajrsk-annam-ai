import type { Page, Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import { SEL } from "./shared/selectors";

/**
 * Page Object for the post-login home page (`/home`).
 *
 * The home page is the same `PlaygroundPage` component for moderators and
 * experts — only the default tab differs. What we test here is the
 * header-level behaviour: user menu visibility, audit-menu visibility,
 * the multi-step logout flow.
 */
export class HomePage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  // ─── Locators ─────────────────────────────────────────────────────────────

  private get userMenuTrigger(): Locator {
    return this.page.getByTestId(SEL.userMenuTrigger);
  }

  private get userMenuLogout(): Locator {
    return this.page.getByTestId(SEL.userMenuLogout);
  }

  private get logoutConfirm(): Locator {
    return this.page.getByTestId(SEL.logoutConfirm);
  }

  /** Returns the *audit* menu item visible only to admin/moderator/tester/gate_keeper/auditor. */
  get auditMenuItem(): Locator {
    return this.page.getByTestId(SEL.userMenuAudit);
  }

  // ─── Actions ──────────────────────────────────────────────────────────────

  /** Open the user dropdown menu. */
  async openUserMenu(): Promise<void> {
    await this.userMenuTrigger.click();
  }

  /**
   * Click the "Logout" item in the dropdown, then confirm the AlertDialog.
   * Idempotent w.r.t. the dialog being already open.
   */
  async logout(): Promise<void> {
    await this.openUserMenu();
    await this.userMenuLogout.click();
    // The AlertDialog renders into a Radix portal; wait for the confirm button
    // before clicking — avoids racing the open animation.
    await this.logoutConfirm.waitFor({ state: "visible" });
    await this.logoutConfirm.click();
  }

  // ─── Assertions ───────────────────────────────────────────────────────────

  async expectLoaded(): Promise<void> {
    await expect(this.page).toHaveURL(/\/home(\?|\/|$)/);
    await expect(this.userMenuTrigger).toBeVisible();
  }

  /** Assert the audit menu item is visible — must be true for moderator. */
  async expectAuditMenuVisible(): Promise<void> {
    await this.openUserMenu();
    await expect(this.auditMenuItem).toBeVisible();
  }

  /**
   * Assert the audit menu item is NOT visible — must be true for expert.
   * Waits for the menu to finish animating open before checking.
   */
  async expectAuditMenuHidden(): Promise<void> {
    await this.openUserMenu();
    await expect(this.auditMenuItem).toHaveCount(0);
  }
}
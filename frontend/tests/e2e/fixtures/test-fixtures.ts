import { test as base } from "@playwright/test";
import { AuthPage } from "../pages/auth.page";
import { HomePage } from "../pages/home.page";
import { moderator, expert, type TestUser } from "../utils/user-factory";

/**
 * Extended `test` fixture that exposes the page-object classes and a
 * fast-path login helper that signs the user in via the real form (not
 * a storage-state hack — we want to exercise the actual UI flow).
 *
 * Usage:
 *
 *   import { test, expect } from "../fixtures/test-fixtures";
 *
 *   test("AUTH-01 moderator can log in", async ({ page, authPage, loginAsModerator }) => {
 *     await loginAsModerator();           // navigates to /auth, fills, submits
 *     await expect(page).toHaveURL(/\/home/);
 *   });
 */

export type TestUserRole = "moderator" | "expert";

export const test = base.extend<{
  authPage: AuthPage;
  homePage: HomePage;
  loginAsModerator: () => Promise<void>;
  loginAsExpert: () => Promise<void>;
  loginAs: (role: TestUserRole) => Promise<void>;
  moderatorUser: TestUser;
  expertUser: TestUser;
}>({
  authPage: async ({ page }, use) => {
    await use(new AuthPage(page));
  },
  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },

  // These are read once at fixture construction time. If you change env
  // mid-run, restart the test runner.
  moderatorUser: async ({}, use) => {
    await use(moderator());
  },
  expertUser: async ({}, use) => {
    await use(expert());
  },

  loginAsModerator: async ({ authPage, moderatorUser }, use) => {
    await use(async () => {
      await authPage.goto();
      await authPage.login(moderatorUser.email, moderatorUser.password);
    });
  },
  loginAsExpert: async ({ authPage, expertUser }, use) => {
    await use(async () => {
      await authPage.goto();
      await authPage.login(expertUser.email, expertUser.password);
    });
  },
  loginAs: async ({ authPage, moderatorUser, expertUser }, use) => {
    await use(async (role: TestUserRole) => {
      await authPage.goto();
      const user = role === "moderator" ? moderatorUser : expertUser;
      await authPage.login(user.email, user.password);
    });
  },
});

export { expect } from "@playwright/test";

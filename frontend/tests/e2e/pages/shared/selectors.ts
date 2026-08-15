/**
 * Single source of truth for every `data-testid` the E2E suite hangs off.
 *
 * Rules of the road:
 *   - The string here must match the `data-testid="..."` attribute in the
 *     React component verbatim.
 *   - When the component is restyled, the `data-testid` MUST stay (or this
 *     file gets updated in the same PR). That's the whole point of the
 *     test-id contract.
 *   - Keep the values flat strings — no template-literal nesting at the
 *     call site, so `find` across the codebase works for reviewers.
 */

export const SEL = {
  // Auth form (§7.1)
  authForm: "auth-form",
  authFieldEmail: "auth-field-email",
  authFieldPassword: "auth-field-password",
  authSubmit: "auth-submit",
  // Forgot-password link toggles the mode to "forgot" — used by future tests.
  authForgotLink: "auth-forgot-link",
  // Mode switcher (Sign In <-> Create Account) — used by future tests.
  authModeSwitch: "auth-mode-switch",

  // User menu (header avatar dropdown) — used by AUTH-04 / AUTH-06
  userMenuTrigger: "user-menu-trigger",
  userMenuAudit: "user-menu-audit",
  userMenuLogout: "user-menu-logout",
  logoutConfirm: "logout-confirm",

  // Sonner toast container — Sonner renders toasts with `data-sonner-toast`
  // and our `<Toaster>` is positioned bottom-right. Used by AUTH-02 to
  // assert the "Invalid Credentials" error.
  sonnerToast: "[data-sonner-toast]",
} as const;

export type SelectorKey = keyof typeof SEL;

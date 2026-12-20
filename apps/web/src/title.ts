const names: ReadonlyMap<string, string> = new Map([
  ["/login", "Log in"],
  ["/register", "Create an account"],
  ["/verify-email", "Verify your email"],
  ["/", "Home"],
  ["/about-me", "About me"],
  ["/personal-details", "Edit personal details"],
  ["/change-password", "Change password"],
]);

/**
 * The browser tab title for the page at `path` (specs/modules/web-title.md).
 * Its paths must match the pages `App` routes to.
 */
export function pageTitle(path: string): string {
  return `${names.get(path) ?? "Page not found"} · Project TX`;
}

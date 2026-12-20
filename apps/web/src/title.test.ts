import { describe, expect, it } from "vitest";
import { pageTitle } from "./title.ts";

describe("pageTitle", () => {
  it.each([
    ["/login", "Log in · Project TX"],
    ["/register", "Create an account · Project TX"],
    ["/verify-email", "Verify your email · Project TX"],
    ["/", "Home · Project TX"],
    ["/about-me", "About me · Project TX"],
    ["/personal-details", "Edit personal details · Project TX"],
    ["/change-password", "Change password · Project TX"],
  ])("WTITLE-1: %s gives %s", (path, title) => {
    expect(pageTitle(path)).toBe(title);
  });

  it.each([
    "/no-such-page",
    "",
    "/login/",
    "/about-me/",
    "/LOGIN",
    "/about-me/extra",
    "constructor",
    "__proto__",
  ])("WTITLE-2: %j is not found", (path) => {
    expect(pageTitle(path)).toBe("Page not found · Project TX");
  });
});

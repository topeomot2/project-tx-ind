import { describe, it } from "vitest";
import fc from "fast-check";
import { expect } from "vitest";
import { resolveTheme, type ThemeChoice } from "./theme.ts";

// specs/modules/web-theme.md: invariants.

/** Every ThemeChoice the spec names. */
const choices = fc.constantFrom<ThemeChoice>("system", "light", "dark");

describe("resolve theme", () => {
  it("WTHEME-5: a chosen theme wins, and system follows the system", () => {
    fc.assert(
      fc.property(choices, fc.boolean(), (choice, systemPrefersDark) => {
        const theme = resolveTheme(choice, systemPrefersDark);

        if (choice === "system") {
          expect(theme).toBe(systemPrefersDark ? "dark" : "light");
        } else {
          expect(theme).toBe(choice);
        }
      }),
    );
  });
});

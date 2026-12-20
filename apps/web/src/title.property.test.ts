import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { pageTitle } from "./title.ts";

const routed = [
  "/login",
  "/register",
  "/verify-email",
  "/",
  "/about-me",
  "/personal-details",
  "/change-password",
];

describe("pageTitle", () => {
  it("WTITLE-3: every other path is not found", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.string().map((s) => `/${s}`),
          fc.constantFrom(...routed).chain((p) =>
            fc.oneof(
              fc.string({ minLength: 1 }).map((s) => p + s),
              fc.constant(p.toUpperCase()),
              fc.constant(`${p}/`),
            ),
          ),
        ),
        (path) => {
          fc.pre(!routed.includes(path));
          expect(pageTitle(path)).toBe("Page not found · Project TX");
        },
      ),
    );
  });
});

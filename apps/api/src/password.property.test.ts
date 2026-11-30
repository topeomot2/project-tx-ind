import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { testPasswords } from "./testing/test-passwords.ts";

// The properties hold for any setting, so they use the cheap test hasher.
const { hashPassword, verifyPassword } = testPasswords;

/** 1 to 128 code points of any kind. */
const password = fc.string({ unit: "binary", minLength: 1, maxLength: 128 });

const slow = { numRuns: 10 };

describe("password hashing properties", () => {
  it("PWD-5: every password verifies against its own hash", async () => {
    await fc.assert(
      fc.asyncProperty(password, async (p) => {
        expect(await verifyPassword(p, await hashPassword(p))).toBe(true);
      }),
      slow,
    );
  }, 60_000);

  it("PWD-6: no other password verifies against a hash", async () => {
    const twoPasswords = fc
      .tuple(password, password)
      .filter(([p, q]) => p.normalize("NFKC") !== q.normalize("NFKC"));

    await fc.assert(
      fc.asyncProperty(twoPasswords, async ([p, q]) => {
        expect(await verifyPassword(q, await hashPassword(p))).toBe(false);
      }),
      slow,
    );
  }, 60_000);
});

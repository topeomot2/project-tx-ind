import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AboutMeTextSchema, PasswordSchema } from "./index.ts";

describe("PasswordSchema properties", () => {
  it("UCON-9: accepts a password exactly when it has 15 to 128 code points", () => {
    // Build the password from a known number of code points, so the
    // expected length comes from the generator, not from counting.
    const codePoint = fc.string({ unit: "binary", minLength: 1, maxLength: 1 });
    const password = fc.array(codePoint, { maxLength: 160 });

    fc.assert(
      fc.property(password, (parts) => {
        const result = PasswordSchema.safeParse(parts.join(""));

        expect(result.success).toBe(parts.length >= 15 && parts.length <= 128);
      }),
    );
  });
});

describe("AboutMeTextSchema properties", () => {
  it("UCON-18: accepts an About Me exactly when its trimmed form has at most 1000 code points", () => {
    // Non-space code points between outer spaces: the trimmed length is
    // the number of parts, known from the generator.
    const letter = fc
      .string({ unit: "binary", minLength: 1, maxLength: 1 })
      .filter((part) => part.trim() === part && part.trim() !== "");
    const text = fc.record({
      parts: fc.array(letter, { minLength: 950, maxLength: 1050 }),
      before: fc.nat({ max: 3 }),
      after: fc.nat({ max: 3 }),
    });

    fc.assert(
      fc.property(text, ({ parts, before, after }) => {
        const raw = " ".repeat(before) + parts.join("") + " ".repeat(after);

        expect(AboutMeTextSchema.safeParse(raw).success).toBe(
          parts.length <= 1000,
        );
      }),
    );
  });
});

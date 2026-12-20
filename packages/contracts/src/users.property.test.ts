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
  it("UCON-18: accepts an About Me exactly when its trimmed form has at most 1000 code points and holds no U+0000", () => {
    // Non-space code points between outer spaces: the trimmed length is
    // the number of parts, known from the generator. U+0000 is not a
    // space, so trimming keeps it; it is left out of the letters and put
    // in at most once, so the generator also knows whether it is there.
    const nul = String.fromCharCode(0);
    const letter = fc
      .string({ unit: "binary", minLength: 1, maxLength: 1 })
      .filter(
        (part) => part.trim() === part && part.trim() !== "" && part !== nul,
      );
    const text = fc.record({
      parts: fc.array(letter, { minLength: 950, maxLength: 1050 }),
      nulAt: fc.option(fc.nat()),
      before: fc.nat({ max: 3 }),
      after: fc.nat({ max: 3 }),
    });

    fc.assert(
      fc.property(text, ({ parts, nulAt, before, after }) => {
        const all =
          nulAt === null
            ? parts
            : parts.toSpliced(nulAt % (parts.length + 1), 0, nul);
        const raw = " ".repeat(before) + all.join("") + " ".repeat(after);

        expect(AboutMeTextSchema.safeParse(raw).success).toBe(
          all.length <= 1000 && nulAt === null,
        );
      }),
    );
  });
});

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
    // the number of parts, known from the generator. Whether a null is in
    // the text is known from the generator too.
    const nul = String.fromCharCode(0);
    const letter = fc
      .string({ unit: "binary", minLength: 1, maxLength: 1 })
      .filter(
        (part) => part.trim() === part && part.trim() !== "" && part !== nul,
      );
    const text = fc.record({
      parts: fc.array(letter, { minLength: 950, maxLength: 1050 }),
      before: fc.nat({ max: 3 }),
      after: fc.nat({ max: 3 }),
      // Where to put nulls, as indexes into the parts. Most runs get
      // none; the rest get one or more, so both outcomes are common.
      nulls: fc.oneof(
        fc.constant<number[]>([]),
        fc.array(fc.nat({ max: 1049 }), { minLength: 1, maxLength: 3 }),
      ),
    });

    fc.assert(
      fc.property(text, ({ parts, before, after, nulls }) => {
        const withNulls = parts.map((part, index) =>
          nulls.includes(index) ? nul : part,
        );
        const holdsNull = nulls.some((index) => index < parts.length);
        const raw = " ".repeat(before) + withNulls.join("") + " ".repeat(after);

        expect(AboutMeTextSchema.safeParse(raw).success).toBe(
          parts.length <= 1000 && !holdsNull,
        );
      }),
    );
  });
});

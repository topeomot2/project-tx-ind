import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { registerErrors } from "./forms.ts";
import { changePasswordErrors } from "./forms.ts";

const letters = (min: number, max: number) =>
  fc.stringMatching(new RegExp(`^[a-z]{${String(min)},${String(max)}}$`));

/** Built from the spec's rules, not from the contract under test. */
const names = fc
  .tuple(
    fc.stringMatching(/^[A-Za-zÀ-ÿ0-9 ]{1,96}$/).map((s) => s.trim()),
    fc.constantFrom("", " ", "  "),
  )
  .filter(([core]) => core.length > 0)
  .map(([core, pad]) => `${pad}${core}${pad}`);
const emails = fc
  .tuple(letters(1, 20), letters(1, 20), letters(2, 6))
  .map(([local, domain, tld]) => `${local}@${domain}.${tld}`);
const passwords = fc
  .array(fc.string({ unit: "grapheme-ascii", minLength: 1, maxLength: 1 }), {
    minLength: 15,
    maxLength: 128,
  })
  .map((chars) => chars.join(""));

describe("register form checks", () => {
  it("WFORM-5: any form within the rules has no messages", () => {
    fc.assert(
      fc.property(names, emails, passwords, (name, email, password) => {
        expect(registerErrors({ name, email, password })).toEqual({});
      }),
    );
  });
});

describe("change password form checks", () => {
  it("WFORM-9: matching passwords within the rules have no messages", () => {
    const matchMessage = "The new passwords do not match.";
    // Any code point but the surrogate halves, so each is one character.
    const codePoint = fc
      .integer({ min: 0, max: 0x10ffff - 0x800 })
      .map((n) => String.fromCodePoint(n >= 0xd800 ? n + 0x800 : n));
    const currentPasswords = fc.string({
      unit: "binary-ascii",
      minLength: 1,
      maxLength: 512,
    });
    const newPasswordChars = fc.array(codePoint, {
      minLength: 15,
      maxLength: 128,
    });
    // Other confirmations: anything, and near misses of the new password.
    const cases = newPasswordChars.chain((chars) => {
      const newPassword = chars.join("");
      return fc.tuple(
        currentPasswords,
        fc.constant(newPassword),
        fc
          .oneof(
            fc.string(),
            fc.constant(chars.slice(0, -1).join("")),
            fc.constant(`${newPassword} `),
            fc.constant(` ${newPassword}`),
          )
          .filter((other) => other !== newPassword),
      );
    });

    fc.assert(
      fc.property(cases, ([currentPassword, newPassword, other]) => {
        const matching = changePasswordErrors({
          currentPassword,
          newPassword,
          confirmPassword: newPassword,
        });
        const different = changePasswordErrors({
          currentPassword,
          newPassword,
          confirmPassword: other,
        });

        expect(matching).toEqual({});
        expect(different).toEqual({ confirmPassword: matchMessage });
      }),
    );
  });
});

// The review on PR 107 found that confirm used the link up before writing
// the new password: a failure in between left the old password and a dead
// link. These check that confirm is one step. Not a requirement of its own,
// so no ID in the names.
import { describe, expect, it } from "vitest";
import { createAccounts } from "./accounts.ts";
import { createPasswordReset } from "./password-reset.ts";
import { fakeAccountStore } from "./testing/fake-account-store.ts";
import { fakeMailer } from "./testing/fake-mailer.ts";
import { testPasswords } from "./testing/test-passwords.ts";

const ada = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  password: "correct horse battery",
};
const newPassword = "a brand new password";
const wrong = "not the right password at all";

/** Reset and accounts over a store whose `failing` write throws once. */
function setup(failing: "setPasswordHash" | "clearLoginFailures") {
  const inner = fakeAccountStore({ verifyOnInsert: true });
  let fail = true;
  const store = {
    ...inner,
    async [failing](...args: [string, string]) {
      if (fail) {
        fail = false;
        throw new Error(`${failing} lost the database`);
      }
      return failing === "setPasswordHash"
        ? inner.setPasswordHash(...args)
        : inner.clearLoginFailures(args[0]);
    },
  };
  const now = () => new Date("2026-12-21T12:00:00.000Z");
  const mailer = fakeMailer();
  const deps = { store, now, passwords: testPasswords };
  const reset = createPasswordReset({
    ...deps,
    mailer,
    webUrl: "http://web.test",
    log: () => undefined,
  });
  const accounts = createAccounts({
    ...deps,
    jwtSecret: "test-secret-that-is-at-least-32-characters",
  });
  const token = () => {
    const match = /token=([^\s]+)/.exec(mailer.sent.at(-1)?.text ?? "");
    return match?.[1] ?? "";
  };
  return { reset, accounts, store, token };
}

describe("confirming a reset is one step", () => {
  for (const failing of ["setPasswordHash", "clearLoginFailures"] as const) {
    it(`keeps the link, the hold and the old password when ${failing} fails`, async () => {
      const { reset, accounts, store, token } = setup(failing);
      await accounts.register(ada);
      for (let i = 0; i < 5; i += 1) {
        await accounts.logIn({ ...ada, password: wrong });
      }
      const before = await store.findUserByEmail(ada.email);
      await reset.request(ada.email);

      await expect(reset.confirm(token(), newPassword)).rejects.toThrow(
        "lost the database",
      );

      const after = await store.findUserByEmail(ada.email);
      expect(after).toEqual(before);
      expect(await store.countLoginFailures(ada.email, new Date(0))).toBe(5);

      // The same link works once the database is back.
      expect(await reset.confirm(token(), newPassword)).toEqual({
        ok: true,
        value: null,
      });
      expect((await accounts.logIn({ ...ada, password: newPassword })).ok).toBe(
        true,
      );
    });
  }
});

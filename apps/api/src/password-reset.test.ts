import { describe, expect, it } from "vitest";
import { SessionSchema } from "@repo/contracts";
import { createAccounts } from "./accounts.ts";
import type { AccountStore } from "./accounts.ts";
import type { Email, Mailer } from "./mailer.ts";
import { createPasswordReset } from "./password-reset.ts";
import { fakeAccountStore } from "./testing/fake-account-store.ts";
import { fakeMailer } from "./testing/fake-mailer.ts";
import { testPasswords } from "./testing/test-passwords.ts";

const secret = "test-secret-that-is-at-least-32-characters";
const ada = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  password: "correct horse battery",
};
const grace = {
  name: "Grace Hopper",
  email: "grace@example.com",
  password: "cobol compiler pioneer",
};
const newPassword = "a brand new password";
const linkPattern = /http:\/\/web\.test\/reset-password\?token=([^\s]+)/g;

/**
 * Password reset and accounts over one fake store and mailer, with a clock
 * the test moves by hand. New users are verified unless `verified` is false.
 * `logged` holds every message passed to `log`.
 */
function setup({ start = "2026-12-21T12:00:00.000Z", verified = true } = {}) {
  const clock = { now: new Date(start) };
  const store = fakeAccountStore({ verifyOnInsert: verified });
  const mailer = fakeMailer();
  const now = () => clock.now;
  const logged: string[] = [];
  const reset = createPasswordReset({
    store,
    mailer,
    now,
    webUrl: "http://web.test",
    passwords: testPasswords,
    log: (message) => {
      logged.push(message);
    },
  });
  const accounts = createAccounts({
    store,
    now,
    jwtSecret: secret,
    passwords: testPasswords,
  });
  return { reset, accounts, store, mailer, clock, logged };
}

/** The tokens of every reset link in an email's text. */
function tokensIn(text: string): string[] {
  return [...text.matchAll(linkPattern)].map(([, token]) => token ?? "");
}

/** The tokens of every reset link sent to `to`, oldest first. */
function tokensSentTo(
  mailer: ReturnType<typeof fakeMailer>,
  to: string,
): string[] {
  return mailer.sent
    .filter((email) => email.to === to)
    .flatMap((email) => tokensIn(email.text));
}

const changedSubject = "Your password was changed";

/** The "password changed" emails sent so far. */
function changedEmails(mailer: ReturnType<typeof fakeMailer>): Email[] {
  return mailer.sent.filter((email) => email.subject === changedSubject);
}

/**
 * Like `setup`, over a store whose `setPasswordHash` rejects while
 * `failSetPasswordHash(true)` is in force.
 */
function setupFailingStore() {
  const clock = { now: new Date("2026-12-21T12:00:00.000Z") };
  const inner = fakeAccountStore({ verifyOnInsert: true });
  let failing = false;
  const store: AccountStore = {
    ...inner,
    async setPasswordHash(userId, passwordHash) {
      if (failing) {
        throw new Error("setPasswordHash lost the database");
      }
      return inner.setPasswordHash(userId, passwordHash);
    },
  };
  const mailer = fakeMailer();
  const now = () => clock.now;
  const reset = createPasswordReset({
    store,
    mailer,
    now,
    webUrl: "http://web.test",
    passwords: testPasswords,
    log: () => undefined,
  });
  const accounts = createAccounts({
    store,
    now,
    jwtSecret: secret,
    passwords: testPasswords,
  });
  const failSetPasswordHash = (fail: boolean) => {
    failing = fail;
  };
  return { reset, accounts, mailer, clock, failSetPasswordHash };
}

// specs/modules/password-reset.md
describe("password reset", () => {
  it("PRESET-1: request emails one link to the user", async () => {
    const { reset, accounts, mailer } = setup();
    await accounts.register(ada);

    await reset.request("Ada@Example.com");

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.to).toBe("ada@example.com");
    expect(mailer.sent[0]?.subject).toBe("Reset your password");
    const tokens = tokensIn(mailer.sent[0]?.text ?? "");
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).not.toBe("");
  });

  it("PRESET-2: request sends nothing for an unknown email, and works for an unverified user", async () => {
    const { reset, accounts, mailer } = setup({ verified: false });
    await accounts.register(grace);

    await reset.request("nobody@example.com");
    const afterUnknown = mailer.sent.length;
    await reset.request("grace@example.com");

    expect(afterUnknown).toBe(0);
    expect(mailer.sent.map((email) => email.to)).toEqual(["grace@example.com"]);
    expect(tokensIn(mailer.sent[0]?.text ?? "")).toHaveLength(1);
  });

  it("PRESET-3: confirm sets the new password and ends the old sessions", async () => {
    const { reset, accounts, mailer } = setup();
    await accounts.register(ada);
    const loggedIn = await accounts.logIn(ada);
    const oldToken = SessionSchema.parse(
      loggedIn.ok ? loggedIn.value : undefined,
    ).token;
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");

    const result = await reset.confirm(token, newPassword);
    const oldSession = await accounts.authenticate(oldToken);
    const withNew = await accounts.logIn({ ...ada, password: newPassword });
    const withOld = await accounts.logIn(ada);

    expect(result).toEqual({ ok: true, value: null });
    expect(oldSession).toBeUndefined();
    expect(withNew.ok).toBe(true);
    expect(withOld).toEqual({ ok: false, code: "invalid_credentials" });
  });

  it("PRESET-4: a link works once", async () => {
    const { reset, accounts, mailer } = setup();
    await accounts.register(ada);
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");

    const first = await reset.confirm(token, newPassword);
    const second = await reset.confirm(token, "another valid password");
    const unknown = await reset.confirm("never-sent", "another valid password");
    const withFirst = await accounts.logIn({ ...ada, password: newPassword });

    expect(first).toEqual({ ok: true, value: null });
    expect(second).toEqual({ ok: false, code: "invalid_token" });
    expect(unknown).toEqual({ ok: false, code: "invalid_token" });
    expect(withFirst.ok).toBe(true);
  });

  it("PRESET-5: a link expires after an hour", async () => {
    const { reset, accounts, mailer, clock } = setup({
      start: "2026-12-21T12:00:00.000Z",
    });
    await accounts.register(ada);
    await accounts.register(grace);
    await reset.request("ada@example.com");
    await reset.request("grace@example.com");
    const [adaToken = ""] = tokensSentTo(mailer, "ada@example.com");
    const [graceToken = ""] = tokensSentTo(mailer, "grace@example.com");

    clock.now = new Date("2026-12-21T12:59:59.999Z");
    const forAda = await reset.confirm(adaToken, newPassword);
    clock.now = new Date("2026-12-21T13:00:00.000Z");
    const forGrace = await reset.confirm(graceToken, newPassword);
    const graceWithOld = await accounts.logIn(grace);

    expect(forAda).toEqual({ ok: true, value: null });
    expect(forGrace).toEqual({ ok: false, code: "invalid_token" });
    expect(graceWithOld.ok).toBe(true);
  });

  it("PRESET-6: using one link makes the user's other links useless", async () => {
    const { reset, accounts, mailer } = setup();
    await accounts.register(ada);
    await accounts.register(grace);
    await reset.request("ada@example.com");
    await reset.request("grace@example.com");
    await reset.request("ada@example.com");
    await reset.request("grace@example.com");
    const [adaFirst = "", adaSecond = ""] = tokensSentTo(
      mailer,
      "ada@example.com",
    );
    const [graceFirst = ""] = tokensSentTo(mailer, "grace@example.com");

    const second = await reset.confirm(adaSecond, newPassword);
    const first = await reset.confirm(adaFirst, "another valid password");
    const forGrace = await reset.confirm(graceFirst, newPassword);

    expect(adaFirst).not.toBe(adaSecond);
    expect(second).toEqual({ ok: true, value: null });
    expect(first).toEqual({ ok: false, code: "invalid_token" });
    expect(forGrace).toEqual({ ok: true, value: null });
  });

  it("PRESET-7: a reset clears the email's login failures", async () => {
    const { reset, accounts, mailer } = setup();
    await accounts.register(ada);
    for (let i = 0; i < 5; i += 1) {
      await accounts.logIn({ ...ada, password: "not the password at all" });
    }
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");

    const confirmed = await reset.confirm(token, newPassword);
    const loggedIn = await accounts.logIn({ ...ada, password: newPassword });

    expect(confirmed).toEqual({ ok: true, value: null });
    expect(loggedIn.ok).toBe(true);
  });

  it("PRESET-8: the store never sees the token or the new password", async () => {
    const { reset, accounts, mailer, store } = setup();
    await accounts.register(ada);

    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");
    const confirmed = await reset.confirm(token, newPassword);

    expect(token).not.toBe("");
    expect(confirmed).toEqual({ ok: true, value: null });
    const received = JSON.stringify(store.received);
    expect(received).not.toContain(token);
    expect(received).not.toContain(newPassword);
  });

  it("PRESET-9: a successful confirm emails the user once, without the link", async () => {
    const { reset, accounts, mailer } = setup();
    await accounts.register(ada);
    await accounts.register(grace);
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");
    mailer.sent.length = 0;

    const confirmed = await reset.confirm(token, newPassword);

    expect(token).not.toBe("");
    expect(confirmed).toEqual({ ok: true, value: null });
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.to).toBe("ada@example.com");
    expect(mailer.sent[0]?.subject).toBe(changedSubject);
    const text = mailer.sent[0]?.text ?? "";
    expect(text).not.toContain("http");
    expect(text).not.toContain(token);
    expect(text).not.toContain(newPassword);
    expect(mailer.sent.filter((email) => email.to === grace.email)).toEqual([]);
  });

  it("PRESET-10: no email when nothing changed", async () => {
    const { reset, accounts, mailer, clock, failSetPasswordHash } =
      setupFailingStore();
    await accounts.register(ada);
    await accounts.register(grace);
    await reset.request("grace@example.com");
    const [graceToken = ""] = tokensSentTo(mailer, "grace@example.com");
    clock.now = new Date("2026-12-21T13:00:00.000Z");
    await reset.request("ada@example.com");
    const [adaToken = ""] = tokensSentTo(mailer, "ada@example.com");

    const unknown = await reset.confirm("never-sent", newPassword);
    const expired = await reset.confirm(graceToken, newPassword);
    failSetPasswordHash(true);
    await expect(reset.confirm(adaToken, newPassword)).rejects.toThrow(
      "lost the database",
    );
    failSetPasswordHash(false);
    const withOld = await accounts.logIn(ada);
    const changedBefore = changedEmails(mailer);

    expect(unknown).toEqual({ ok: false, code: "invalid_token" });
    expect(expired).toEqual({ ok: false, code: "invalid_token" });
    expect(withOld.ok).toBe(true);
    expect(changedBefore).toEqual([]);

    // The same link works once the store does, and that does send one: the
    // fake mailer would have seen a "password changed" email above.
    expect(await reset.confirm(adaToken, newPassword)).toEqual({
      ok: true,
      value: null,
    });
    expect(changedEmails(mailer).map((email) => email.to)).toEqual([
      "ada@example.com",
    ]);
  });

  it('PRESET-11: a failed "password changed" email does not undo the reset', async () => {
    const { reset, accounts, mailer, logged } = setup();
    await accounts.register(ada);
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");
    const refusal = new Error("550 mailbox ada@example.com refused");
    refusal.name = "MailRejected";
    mailer.failWith = refusal;

    const confirmed = await reset.confirm(token, newPassword);
    const withNew = await accounts.logIn({ ...ada, password: newPassword });
    const withOld = await accounts.logIn(ada);

    expect(token).not.toBe("");
    expect(confirmed).toEqual({ ok: true, value: null });
    expect(withNew.ok).toBe(true);
    expect(withOld).toEqual({ ok: false, code: "invalid_credentials" });
    expect(logged).toEqual(["A password changed email failed: MailRejected"]);
    expect(logged.join("\n")).not.toContain("ada@example.com");
  });

  it('PRESET-11: a failed "password changed" email that is not an Error logs "unknown error"', async () => {
    const store = fakeAccountStore({ verifyOnInsert: true });
    const now = () => new Date("2026-12-21T12:00:00.000Z");
    const sent: Email[] = [];
    let refuse = false;
    const mailer: Mailer = {
      send(email) {
        if (refuse) {
          // PRESET-11: a rejection that is not an Error, naming the recipient.
          // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the requirement is about a non-Error rejection
          return Promise.reject("550 mailbox ada@example.com refused");
        }
        sent.push({ ...email });
        return Promise.resolve();
      },
    };
    const logged: string[] = [];
    const reset = createPasswordReset({
      store,
      mailer,
      now,
      webUrl: "http://web.test",
      passwords: testPasswords,
      log: (message) => {
        logged.push(message);
      },
    });
    const accounts = createAccounts({
      store,
      now,
      jwtSecret: secret,
      passwords: testPasswords,
    });
    await accounts.register(ada);
    await reset.request("ada@example.com");
    const [token = ""] = sent.flatMap((email) => tokensIn(email.text));
    refuse = true;

    const confirmed = await reset.confirm(token, newPassword);
    const withNew = await accounts.logIn({ ...ada, password: newPassword });

    expect(token).not.toBe("");
    expect(confirmed).toEqual({ ok: true, value: null });
    expect(withNew.ok).toBe(true);
    expect(logged).toEqual(["A password changed email failed: unknown error"]);
  });
});

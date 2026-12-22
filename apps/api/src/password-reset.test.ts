import { describe, expect, it, vi } from "vitest";
import { SessionSchema } from "@repo/contracts";
import { createAccounts, type AccountStore } from "./accounts.ts";
import type { Mailer } from "./mailer.ts";
import type { PasswordHasher } from "./password.ts";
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
type FakeStore = ReturnType<typeof fakeAccountStore>;
const linkPattern = /http:\/\/web\.test\/reset-password\?token=([^\s]+)/g;

/**
 * Password reset and accounts over one fake store and mailer, with a clock
 * the test moves by hand. New users are verified unless `verified` is false.
 */
function setup({
  start = "2026-12-21T12:00:00.000Z",
  verified = true,
  wrapStore = (inner: FakeStore): FakeStore => inner,
  passwords = testPasswords,
} = {}) {
  const clock = { now: new Date(start) };
  const fake = fakeAccountStore({ verifyOnInsert: verified });
  const store = wrapStore(fake);
  const logged: string[] = [];
  const base = fakeMailer();
  const attempts = { count: 0 };
  const behaviour: { send: Mailer["send"] } = {
    send: (email) => base.send(email),
  };
  const mailer = {
    get sent() {
      return base.sent;
    },
    send: (email: Parameters<Mailer["send"]>[0]) => {
      attempts.count += 1;
      return behaviour.send(email);
    },
  };
  const now = () => clock.now;
  const reset = createPasswordReset({
    store,
    mailer,
    now,
    webUrl: "http://web.test",
    log: (message) => {
      logged.push(message);
    },
    passwords,
  });
  const accounts = createAccounts({
    store,
    now,
    jwtSecret: secret,
    passwords: testPasswords,
  });
  return { reset, accounts, store, mailer, clock, logged, attempts, behaviour };
}

/** The tokens of every reset link in an email's text. */
function tokensIn(text: string): string[] {
  return [...text.matchAll(linkPattern)].map(([, token]) => token ?? "");
}

/** The tokens of every reset link sent to `to`, oldest first. */
function tokensSentTo(
  mailer: { sent: ReturnType<typeof fakeMailer>["sent"] },
  to: string,
): string[] {
  return mailer.sent
    .filter((email) => email.to === to)
    .flatMap((email) => tokensIn(email.text));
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
    const { reset, accounts, mailer, logged, attempts } = setup();
    await accounts.register(ada);
    await accounts.register(grace);
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");
    await reset.request("grace@example.com");
    mailer.sent.length = 0;
    attempts.count = 0;

    const result = await reset.confirm(token, newPassword);

    expect(result).toEqual({ ok: true, value: null });
    expect(mailer.sent).toHaveLength(1);
    const [email] = mailer.sent;
    expect(email?.to).toBe("ada@example.com");
    expect(email?.subject).toBe("Your password was changed");
    expect(email?.text.toLowerCase()).toContain("password");
    expect(email?.text.toLowerCase()).toContain("changed");
    for (const forbidden of [
      "http",
      "://",
      "www.",
      "mailto:",
      "web.test",
      "reset-password",
      token,
      newPassword,
    ]) {
      expect(email?.text).not.toContain(forbidden);
    }
    expect(mailer.sent.some((sent) => sent.to === "grace@example.com")).toBe(
      false,
    );
    expect(logged).toEqual([]);
    expect(attempts.count).toBe(1);

    await reset.request("ada@example.com");
    const [second = ""] = tokensSentTo(mailer, "ada@example.com");
    mailer.sent.length = 0;
    attempts.count = 0;
    const again = await reset.confirm(second, "another new password");
    const login = await accounts.logIn({
      ...ada,
      password: "another new password",
    });

    expect(second).not.toBe("");
    expect(second).not.toBe(token);
    expect(again).toEqual({ ok: true, value: null });
    expect(attempts.count).toBe(1);
    expect(mailer.sent.map((sent) => [sent.to, sent.subject])).toEqual([
      ["ada@example.com", "Your password was changed"],
    ]);
    expect(login.ok).toBe(true);
  });

  it("PRESET-9: an unverified user gets the same email", async () => {
    const { reset, accounts, mailer, attempts } = setup({ verified: false });
    await accounts.register(ada);
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");
    mailer.sent.length = 0;
    attempts.count = 0;

    const result = await reset.confirm(token, newPassword);

    expect(result).toEqual({ ok: true, value: null });
    expect(mailer.sent.map((email) => email.to)).toEqual(["ada@example.com"]);
    expect(mailer.sent[0]?.subject).toBe("Your password was changed");
    expect(attempts.count).toBe(1);
  });

  it("PRESET-9: the email is sent only after the step has resolved", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const stepDone = { value: false };
    let stepFinished: () => void = () => undefined;
    const stepEnded = new Promise<void>((resolve) => {
      stepFinished = resolve;
    });
    const { reset, accounts, mailer, attempts } = setup({
      wrapStore: (inner) => ({
        ...inner,
        async inOneStep<T>(work: (step: AccountStore) => Promise<T>) {
          const result = await inner.inOneStep<T>(work);
          stepDone.value = true;
          stepFinished();
          await gate;
          return result;
        },
      }),
    });
    await accounts.register(ada);
    await reset.request("ada@example.com");
    const [token = ""] = tokensSentTo(mailer, "ada@example.com");
    attempts.count = 0;

    const settled = { value: false };
    const pending = reset.confirm(token, newPassword).then((result) => {
      settled.value = true;
      return result;
    });
    await stepEnded;
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const duringGate = { done: stepDone.value, attempts: attempts.count };
    const resolvedEarly = settled.value;
    open();
    const result = await pending;

    expect(duringGate).toEqual({ done: true, attempts: 0 });
    expect(resolvedEarly).toBe(false);
    expect(result).toEqual({ ok: true, value: null });
    expect(attempts.count).toBe(1);
  });

  it("PRESET-9: two confirmations at once each notify their own user", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let adaStepEnded: () => void = () => undefined;
    const adaWaiting = new Promise<void>((resolve) => {
      adaStepEnded = resolve;
    });
    let calls = 0;
    const { reset, accounts, mailer } = setup({
      wrapStore: (inner) => ({
        ...inner,
        async inOneStep<T>(work: (step: AccountStore) => Promise<T>) {
          calls += 1;
          const mine = calls;
          const result = await inner.inOneStep<T>(work);
          if (mine === 1) {
            adaStepEnded();
            await gate;
          }
          return result;
        },
      }),
    });
    await accounts.register(ada);
    await accounts.register(grace);
    await reset.request("ada@example.com");
    await reset.request("grace@example.com");
    const [adaToken = ""] = tokensSentTo(mailer, "ada@example.com");
    const [graceToken = ""] = tokensSentTo(mailer, "grace@example.com");
    mailer.sent.length = 0;

    const adaPending = reset.confirm(adaToken, newPassword);
    await adaWaiting;
    const graceResult = await reset.confirm(graceToken, newPassword);
    const beforeRelease = mailer.sent.map((sent) => sent.to);
    open();
    const adaResult = await adaPending;

    expect(graceResult).toEqual({ ok: true, value: null });
    expect(adaResult).toEqual({ ok: true, value: null });
    expect(beforeRelease).toEqual(["grace@example.com"]);
    expect(mailer.sent.map((sent) => sent.to).sort()).toEqual([
      "ada@example.com",
      "grace@example.com",
    ]);
  });

  describe("PRESET-10: no email when nothing changed", () => {
    /** A store whose `method` rejects once with `error`, then works. */
    const failOnce =
      (
        method:
          | "setPasswordHash"
          | "clearLoginFailures"
          | "findUserById"
          | "takePasswordReset",
        error: Error,
      ) =>
      (inner: FakeStore): FakeStore => {
        let fail = true;
        const once = () => {
          if (fail) {
            fail = false;
            throw error;
          }
        };
        switch (method) {
          case "setPasswordHash":
            return {
              ...inner,
              async setPasswordHash(id, hash) {
                once();
                return inner.setPasswordHash(id, hash);
              },
            };
          case "clearLoginFailures":
            return {
              ...inner,
              async clearLoginFailures(email) {
                once();
                return inner.clearLoginFailures(email);
              },
            };
          case "takePasswordReset":
            return {
              ...inner,
              async takePasswordReset(hash) {
                once();
                return inner.takePasswordReset(hash);
              },
            };
          case "findUserById":
            return {
              ...inner,
              async findUserById(id) {
                once();
                return inner.findUserById(id);
              },
            };
        }
      };

    it("PRESET-10: an unknown token sends nothing", async () => {
      const { reset, mailer, attempts, logged } = setup();
      mailer.sent.length = 0;

      const result = await reset.confirm("never-sent", newPassword);

      expect(result).toEqual({ ok: false, code: "invalid_token" });
      expect(attempts.count).toBe(0);
      expect(logged).toEqual([]);
    });

    it("PRESET-10: an expired token sends nothing; a newer link still works", async () => {
      const { reset, accounts, mailer, clock, attempts, logged } = setup();
      await accounts.register(ada);
      await reset.request("ada@example.com");
      clock.now = new Date("2026-12-21T12:30:00.000Z");
      await reset.request("ada@example.com");
      const [first = "", second = ""] = tokensSentTo(mailer, "ada@example.com");
      mailer.sent.length = 0;
      attempts.count = 0;

      clock.now = new Date("2026-12-21T13:00:00.000Z");
      const expired = await reset.confirm(first, newPassword);
      const afterExpired = attempts.count;
      const loggedAfterExpired = [...logged];
      const withOld = await accounts.logIn(ada);
      const newer = await reset.confirm(second, newPassword);

      expect(second).not.toBe("");
      expect(second).not.toBe(first);
      expect(expired).toEqual({ ok: false, code: "invalid_token" });
      expect(afterExpired).toBe(0);
      expect(loggedAfterExpired).toEqual([]);
      expect(withOld.ok).toBe(true);
      expect(newer).toEqual({ ok: true, value: null });
      expect(attempts.count).toBe(1);
      expect(mailer.sent.map((sent) => sent.to)).toEqual(["ada@example.com"]);
    });

    it("PRESET-10: a used token sends nothing", async () => {
      const { reset, accounts, mailer, attempts, logged } = setup();
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      const first = await reset.confirm(token, newPassword);
      mailer.sent.length = 0;
      attempts.count = 0;

      const second = await reset.confirm(token, "another new password");
      const withFirst = await accounts.logIn({ ...ada, password: newPassword });

      expect(first).toEqual({ ok: true, value: null });
      expect(second).toEqual({ ok: false, code: "invalid_token" });
      expect(attempts.count).toBe(0);
      expect(mailer.sent).toEqual([]);
      expect(logged).toEqual([]);
      expect(withFirst.ok).toBe(true);
    });

    it("PRESET-10: a failing write sends nothing and passes the error on", async () => {
      const error = new Error("setPasswordHash lost the database");
      const { reset, accounts, mailer, attempts, logged } = setup({
        wrapStore: failOnce("setPasswordHash", error),
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;

      await expect(reset.confirm(token, newPassword)).rejects.toBe(error);
      const withOld = await accounts.logIn(ada);

      expect(attempts.count).toBe(0);
      expect(logged).toEqual([]);
      expect(withOld.ok).toBe(true);
    });

    it("PRESET-10: a failed commit after the work sends nothing; the retry sends once", async () => {
      const error = new Error("the connection closed before COMMIT");
      error.name = "CommitFailed";
      const { reset, accounts, mailer, attempts, logged } = setup({
        wrapStore: (inner) => {
          let first = true;
          return {
            ...inner,
            async inOneStep<T>(work: (step: AccountStore) => Promise<T>) {
              if (!first) {
                return inner.inOneStep<T>(work);
              }
              first = false;
              return inner.inOneStep<T>(async (step) => {
                await work(step);
                throw error;
              });
            },
          };
        },
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      mailer.sent.length = 0;
      attempts.count = 0;

      await expect(reset.confirm(token, newPassword)).rejects.toBe(error);
      const withOld = await accounts.logIn(ada);
      const afterFailure = attempts.count;
      const loggedAfterFailure = [...logged];
      const retry = await reset.confirm(token, newPassword);
      const withNew = await accounts.logIn({ ...ada, password: newPassword });

      expect(afterFailure).toBe(0);
      expect(loggedAfterFailure).toEqual([]);
      expect(withOld.ok).toBe(true);
      expect(retry).toEqual({ ok: true, value: null });
      expect(attempts.count).toBe(1);
      expect(mailer.sent.map((sent) => sent.to)).toEqual(["ada@example.com"]);
      expect(withNew.ok).toBe(true);
    });

    it("PRESET-10: a failing take is not invalid_token, sends nothing; the retry sends once", async () => {
      const error = new Error("takePasswordReset lost the database");
      const { reset, accounts, mailer, attempts, logged } = setup({
        wrapStore: failOnce("takePasswordReset", error),
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;

      await expect(reset.confirm(token, newPassword)).rejects.toBe(error);
      const withOld = await accounts.logIn(ada);
      const afterFailure = attempts.count;
      const loggedAfterFailure = [...logged];
      const retry = await reset.confirm(token, newPassword);

      expect(afterFailure).toBe(0);
      expect(loggedAfterFailure).toEqual([]);
      expect(withOld.ok).toBe(true);
      expect(retry).toEqual({ ok: true, value: null });
      expect(attempts.count).toBe(1);
    });

    it("PRESET-10: a failing hash sends nothing; the retry sends once", async () => {
      const error = new Error("hashPassword ran out of memory");
      let fail = true;
      const passwords: PasswordHasher = {
        ...testPasswords,
        async hashPassword(password) {
          if (fail) {
            fail = false;
            throw error;
          }
          return testPasswords.hashPassword(password);
        },
      };
      const { reset, accounts, mailer, attempts, logged } = setup({
        passwords,
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;

      await expect(reset.confirm(token, newPassword)).rejects.toBe(error);
      const withOld = await accounts.logIn(ada);
      const afterFailure = attempts.count;
      const loggedAfterFailure = [...logged];
      const retry = await reset.confirm(token, newPassword);

      expect(afterFailure).toBe(0);
      expect(loggedAfterFailure).toEqual([]);
      expect(withOld.ok).toBe(true);
      expect(retry).toEqual({ ok: true, value: null });
      expect(attempts.count).toBe(1);
    });

    it("PRESET-10: a failing clear sends nothing; the retry sends once", async () => {
      const error = new Error("clearLoginFailures lost the database");
      const { reset, accounts, mailer, attempts, logged } = setup({
        wrapStore: failOnce("clearLoginFailures", error),
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;

      await expect(reset.confirm(token, newPassword)).rejects.toBe(error);
      const withOld = await accounts.logIn(ada);
      const afterFailure = attempts.count;
      const retry = await reset.confirm(token, newPassword);

      expect(afterFailure).toBe(0);
      expect(withOld.ok).toBe(true);
      expect(retry).toEqual({ ok: true, value: null });
      expect(attempts.count).toBe(1);
      expect(logged).toEqual([]);
    });

    it("PRESET-10: a failing lookup is not invalid_token, sends nothing; the retry sends once", async () => {
      const error = new Error("findUserById lost the database");
      const { reset, accounts, mailer, attempts, logged } = setup({
        wrapStore: failOnce("findUserById", error),
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;

      await expect(reset.confirm(token, newPassword)).rejects.toBe(error);
      const afterFailure = attempts.count;
      const loggedAfterFailure = [...logged];
      const retry = await reset.confirm(token, newPassword);

      expect(afterFailure).toBe(0);
      expect(loggedAfterFailure).toEqual([]);
      expect(retry).toEqual({ ok: true, value: null });
      expect(attempts.count).toBe(1);
    });
  });

  describe("PRESET-11: a failed email does not undo the reset", () => {
    /** Confirms while the mailer holds the send, then refuses it with `reason`. */
    async function confirmWhileHeld(reason: unknown) {
      const parts = setup();
      const { reset, accounts, mailer, attempts, logged, behaviour } = parts;
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;
      let refuse: (reason: unknown) => void = () => undefined;
      behaviour.send = () =>
        new Promise<void>((_resolve, reject) => {
          refuse = reject;
        });

      let settled = false;
      const pending = reset.confirm(token, newPassword).finally(() => {
        settled = true;
      });
      await vi.waitFor(() => {
        expect(attempts.count).toBe(1);
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      const settledWhileHeld = settled;
      const loggedWhileHeld = [...logged];
      refuse(reason);
      const result = await pending;
      const withNew = await accounts.logIn({ ...ada, password: newPassword });
      const withOld = await accounts.logIn(ada);
      return {
        settledWhileHeld,
        loggedWhileHeld,
        result,
        withNew,
        withOld,
        attempts,
        logged,
      };
    }

    it("PRESET-11: an Error from the mailer is logged by name only", async () => {
      const error = new Error("554 refused ada@example.com");
      error.name = "MailRejected";

      const run = await confirmWhileHeld(error);

      expect(run.settledWhileHeld).toBe(false);
      expect(run.loggedWhileHeld).toEqual([]);
      expect(run.result).toEqual({ ok: true, value: null });
      expect(run.withNew.ok).toBe(true);
      expect(run.withOld).toEqual({ ok: false, code: "invalid_credentials" });
      expect(run.attempts.count).toBe(1);
      expect(run.logged).toEqual([
        "A password changed email failed: MailRejected",
      ]);
    });

    it("PRESET-11: another Error name is logged as that name", async () => {
      const error = new Error("timed out sending to ada@example.com");
      error.name = "SmtpTimeout";

      const run = await confirmWhileHeld(error);

      expect(run.result).toEqual({ ok: true, value: null });
      expect(run.withNew.ok).toBe(true);
      expect(run.attempts.count).toBe(1);
      expect(run.logged).toEqual([
        "A password changed email failed: SmtpTimeout",
      ]);
    });

    it("PRESET-11: a thrown non-Error is logged as unknown error", async () => {
      const run = await confirmWhileHeld("ada@example.com refused");

      expect(run.settledWhileHeld).toBe(false);
      expect(run.result).toEqual({ ok: true, value: null });
      expect(run.withNew.ok).toBe(true);
      expect(run.attempts.count).toBe(1);
      expect(run.logged).toEqual([
        "A password changed email failed: unknown error",
      ]);
    });

    it("PRESET-11: a plain object with a name is logged as unknown error", async () => {
      const run = await confirmWhileHeld({
        name: "ada@example.com",
        message: "refused",
      });

      expect(run.result).toEqual({ ok: true, value: null });
      expect(run.withNew.ok).toBe(true);
      expect(run.attempts.count).toBe(1);
      expect(run.logged).toEqual([
        "A password changed email failed: unknown error",
      ]);
    });

    it("PRESET-11: the send starts after the step ended and is awaited", async () => {
      const stepEnded = { value: false };
      const { reset, accounts, mailer, attempts, logged, behaviour } = setup({
        wrapStore: (inner) => ({
          ...inner,
          async inOneStep<T>(work: (step: AccountStore) => Promise<T>) {
            const result = await inner.inOneStep<T>(work);
            stepEnded.value = true;
            return result;
          },
        }),
      });
      await accounts.register(ada);
      await reset.request("ada@example.com");
      const [token = ""] = tokensSentTo(mailer, "ada@example.com");
      attempts.count = 0;
      stepEnded.value = false;
      const calls: boolean[] = [];
      let refuse: (reason: unknown) => void = () => undefined;
      behaviour.send = () => {
        calls.push(stepEnded.value);
        return new Promise<void>((_resolve, reject) => {
          refuse = reject;
        });
      };

      let settled = false;
      const pending = reset.confirm(token, newPassword).finally(() => {
        settled = true;
      });
      await vi.waitFor(() => {
        expect(calls).toHaveLength(1);
      });
      for (let turn = 0; turn < 5; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const withNew = await accounts.logIn({ ...ada, password: newPassword });
      const withOld = await accounts.logIn(ada);
      const state = { settled, logged: [...logged] };
      const error = new Error("554 refused ada@example.com");
      error.name = "MailRejected";
      refuse(error);
      const result = await pending;

      expect(calls).toEqual([true]);
      expect(withNew.ok).toBe(true);
      expect(withOld).toEqual({ ok: false, code: "invalid_credentials" });
      expect(state).toEqual({ settled: false, logged: [] });
      expect(result).toEqual({ ok: true, value: null });
      expect(logged).toEqual(["A password changed email failed: MailRejected"]);
    });
  });
});

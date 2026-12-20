import { describe, expect, it } from "vitest";
import type { User } from "@repo/contracts";
import { MailRejected, type Email, type Mailer } from "./mailer.ts";
import { fakeAccountStore } from "./testing/fake-account-store.ts";
import { createVerification } from "./verification.ts";

/**
 * A mailer that keeps what it sends, and fails the next send with
 * `failNext` once, then works again.
 */
function failingMailer(): Mailer & { sent: Email[]; failNext?: Error } {
  const mailer: Mailer & { sent: Email[]; failNext?: Error } = {
    sent: [],
    send(email) {
      const failure = mailer.failNext;
      if (failure !== undefined) {
        delete mailer.failNext;
        return Promise.reject(failure);
      }
      mailer.sent.push({ ...email });
      return Promise.resolve();
    },
  };
  return mailer;
}

/** Ada with 4 links sent, and her fifth resend failing with `failure`. */
async function fifthSendFails(failure: Error) {
  const store = fakeAccountStore();
  const mailer = failingMailer();
  const verification = createVerification({
    store,
    mailer,
    now: () => new Date("2026-11-27T12:00:00.000Z"),
    webUrl: "http://web.test",
  });
  const stored = await store.insertUser({
    name: "Ada Lovelace",
    email: "ada@example.com",
    passwordHash: "hash",
  });
  if (stored === "email_taken") {
    throw new Error("setup: email taken");
  }
  const ada: User = { id: stored.id, name: stored.name, email: stored.email };
  for (let i = 0; i < 4; i += 1) {
    await verification.sendLink(ada);
  }
  mailer.failNext = failure;
  const failed = await verification.resend("ada@example.com").then(
    () => undefined,
    (error: unknown) => error,
  );
  await verification.resend("ada@example.com");
  return { failed, sent: mailer.sent.length };
}

describe("a resend whose email fails", () => {
  it("does not take a slot when the email was certainly not sent", async () => {
    const refusal = new MailRejected(new Error("421 try later"));

    const { failed, sent } = await fifthSendFails(refusal);

    // The next resend sends the fifth email.
    expect(failed).toBe(refusal);
    expect(sent).toBe(5);
  });

  it("keeps its slot when the email may have been delivered", async () => {
    const lost = new Error("Connection closed unexpectedly");

    const { failed, sent } = await fifthSendFails(lost);

    // The fifth link may have arrived, so the next resend sends nothing.
    expect(failed).toBe(lost);
    expect(sent).toBe(4);
  });
});

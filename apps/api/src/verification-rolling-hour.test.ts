import { describe, expect, it } from "vitest";
import type { User } from "@repo/contracts";
import { fakeAccountStore } from "./testing/fake-account-store.ts";
import { fakeMailer } from "./testing/fake-mailer.ts";
import { createVerification } from "./verification.ts";

describe("the link limit's hour", () => {
  it("is the hour before now, not the clock hour", async () => {
    // Links sent at 12:30 still count at 13:00 and 13:29:59, and stop
    // counting at 13:30. A limit that reset at the top of each hour would
    // send again at 13:00.
    const clock = { now: new Date("2026-11-27T12:30:00.000Z") };
    const store = fakeAccountStore();
    const mailer = fakeMailer();
    const verification = createVerification({
      store,
      mailer,
      now: () => clock.now,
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
    for (let i = 0; i < 5; i += 1) {
      await verification.sendLink(ada);
    }

    const sentAt = async (time: string) => {
      clock.now = new Date(time);
      await verification.resend("ada@example.com");
      return mailer.sent.length;
    };

    expect(await sentAt("2026-11-27T13:00:00.000Z")).toBe(5);
    expect(await sentAt("2026-11-27T13:29:59.000Z")).toBe(5);
    expect(await sentAt("2026-11-27T13:30:00.000Z")).toBe(6);
    expect(mailer.sent[5]?.to).toBe("ada@example.com");
  });
});

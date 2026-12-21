// inOneStep runs a password reset as one Postgres transaction (the review on
// PR 107). Not a requirement of its own, so no ID in the names.
import { startServices, type RunningServices } from "@repo/services";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPostgresAccountStore,
  type PostgresAccountStore,
} from "./account-store.ts";

describe("Postgres account store, one step", () => {
  let services: RunningServices | undefined;
  let store: PostgresAccountStore;

  beforeAll(async () => {
    services = await startServices();
    store = createPostgresAccountStore(services.databaseUrl);
    await store.migrate();
  });

  afterAll(async () => {
    await store.close();
    await services?.stop();
  });

  async function user() {
    const email = `${randomUUID()}@example.com`;
    const inserted = await store.insertUser({
      name: "Ada",
      email,
      passwordHash: "old-hash",
    });
    if (inserted === "email_taken") throw new Error("taken");
    const tokenHash = randomUUID();
    const expiresAt = new Date("2099-01-01T00:00:00.000Z");
    await store.insertPasswordReset({
      userId: inserted.id,
      tokenHash,
      expiresAt,
    });
    await store.insertLoginFailure(email, new Date());
    return { id: inserted.id, email, tokenHash, expiresAt };
  }

  it("keeps nothing it wrote when the work throws", async () => {
    const ada = await user();

    await expect(
      store.inOneStep(async (step) => {
        await step.takePasswordReset(ada.tokenHash);
        await step.setPasswordHash(ada.id, "new-hash");
        await step.clearLoginFailures(ada.email);
        throw new Error("lost the database");
      }),
    ).rejects.toThrow("lost the database");

    expect((await store.findUserById(ada.id))?.passwordHash).toBe("old-hash");
    expect((await store.findUserById(ada.id))?.tokenVersion).toBe(0);
    expect(await store.countLoginFailures(ada.email, new Date(0))).toBe(1);
    expect(await store.takePasswordReset(ada.tokenHash)).toEqual({
      userId: ada.id,
      expiresAt: ada.expiresAt,
    });
  });

  it("keeps everything and returns the work's value when it succeeds", async () => {
    const ada = await user();

    const result = await store.inOneStep(async (step) => {
      const taken = await step.takePasswordReset(ada.tokenHash);
      await step.setPasswordHash(ada.id, "new-hash");
      await step.clearLoginFailures(ada.email);
      return taken?.userId;
    });

    expect(result).toBe(ada.id);
    expect((await store.findUserById(ada.id))?.passwordHash).toBe("new-hash");
    expect(await store.countLoginFailures(ada.email, new Date(0))).toBe(0);
    expect(await store.takePasswordReset(ada.tokenHash)).toBeUndefined();
  });

  it("runs the limited verification insert inside the step, and undoes it", async () => {
    const ada = await user();
    const later = new Date("2099-01-02T00:00:00.000Z");

    await expect(
      store.inOneStep(async (step) => {
        expect(
          await step.insertVerificationWithin({
            userId: ada.id,
            tokenHash: "kept-only-if-the-step-ends-well",
            expiresAt: later,
            max: 1,
            expiresAfter: new Date(0),
          }),
        ).toBe(true);
        expect(
          await step.insertVerificationWithin({
            userId: ada.id,
            tokenHash: "over-the-limit",
            expiresAt: later,
            max: 1,
            expiresAfter: new Date(0),
          }),
        ).toBe(false);
        await step.inOneStep(() => Promise.reject(new Error("inner")));
      }),
    ).rejects.toThrow("inner");

    expect(
      await store.takeVerification("kept-only-if-the-step-ends-well"),
    ).toBeUndefined();
  });
});

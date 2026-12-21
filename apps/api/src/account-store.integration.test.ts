import { startServices, type RunningServices } from "@repo/services";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPostgresAccountStore,
  type PostgresAccountStore,
} from "./account-store.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("Postgres account store", () => {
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

  it("STORE-1: migrate can run twice", async () => {
    await expect(store.migrate()).resolves.toBeUndefined();
  });

  it("STORE-2: a user that was inserted can be found by email and by id", async () => {
    const inserted = await store.insertUser({
      name: "Store Two",
      email: "store2@example.com",
      passwordHash: "h1",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;

    const byEmail = await store.findUserByEmail("store2@example.com");
    const byId = await store.findUserById(id);

    expect(id).toMatch(uuid);
    const expected = {
      id,
      name: "Store Two",
      email: "store2@example.com",
      passwordHash: "h1",
      tokenVersion: 0,
      emailVerified: false,
    };
    expect(byEmail).toEqual(expected);
    expect(byId).toEqual(expected);
  });

  it("STORE-3: inserting an email twice says email_taken", async () => {
    const user = {
      name: "Store Three",
      email: "store3@example.com",
      passwordHash: "h1",
    };
    await store.insertUser(user);

    const second = await store.insertUser(user);

    expect(second).toBe("email_taken");
  });

  it("STORE-4: unknown users are not found", async () => {
    const byEmail = await store.findUserByEmail("nobody@example.com");
    const byId = await store.findUserById(randomUUID());

    expect(byEmail).toBeUndefined();
    expect(byId).toBeUndefined();
  });

  it("STORE-5: a new password hash replaces the old one and bumps the token version", async () => {
    const inserted = await store.insertUser({
      name: "Store Five",
      email: "store5@example.com",
      passwordHash: "h1",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;

    const updated = await store.setPasswordHash(id, "h2");
    const found = await store.findUserById(id);

    expect(updated).toMatchObject({ passwordHash: "h2", tokenVersion: 1 });
    expect(found).toMatchObject({ passwordHash: "h2", tokenVersion: 1 });
  });

  it("STORE-6: ending sessions bumps the token version and keeps the hash", async () => {
    const inserted = await store.insertUser({
      name: "Store Six",
      email: "store6@example.com",
      passwordHash: "h1",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;

    const updated = await store.endSessions(id);
    const found = await store.findUserById(id);

    expect(updated).toMatchObject({ passwordHash: "h1", tokenVersion: 1 });
    expect(found).toMatchObject({ passwordHash: "h1", tokenVersion: 1 });
  });

  it("STORE-7: marking the email verified shows on the user", async () => {
    const inserted = await store.insertUser({
      name: "Store Seven",
      email: "store7@example.com",
      passwordHash: "h1",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;

    await store.markEmailVerified(id);
    const found = await store.findUserById(id);

    expect(found).toEqual({
      id,
      name: "Store Seven",
      email: "store7@example.com",
      passwordHash: "h1",
      tokenVersion: 0,
      emailVerified: true,
    });
  });

  it("STORE-8: a verification can be taken once", async () => {
    const inserted = await store.insertUser({
      name: "Store Eight",
      email: "store8@example.com",
      passwordHash: "h1",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;
    const expiresAt = new Date("2026-11-28T12:00:00.000Z");
    await store.insertVerification({ userId: id, tokenHash: "t8", expiresAt });

    const first = await store.takeVerification("t8");
    const second = await store.takeVerification("t8");
    const unknown = await store.takeVerification("unknown");

    expect(first).toEqual({ userId: id, expiresAt });
    expect(second).toBeUndefined();
    expect(unknown).toBeUndefined();
  });

  it("STORE-9: the About Me given at insert can be found", async () => {
    const withAboutMe = await store.insertUser({
      name: "Store Nine",
      email: "store9@example.com",
      passwordHash: "h1",
      aboutMe: "Nine",
    });
    const without = await store.insertUser({
      name: "Store Nine B",
      email: "store9b@example.com",
      passwordHash: "h1",
    });
    const idWith = withAboutMe === "email_taken" ? "" : withAboutMe.id;
    const idWithout = without === "email_taken" ? "" : without.id;

    const found = await store.findAboutMe(idWith);
    const empty = await store.findAboutMe(idWithout);

    expect(found).toBe("Nine");
    expect(empty).toBe("");
  });
  it("STORE-10: setAboutMe replaces the About Me and nothing else", async () => {
    const inserted = await store.insertUser({
      name: "Store Ten",
      email: "store10@example.com",
      passwordHash: "h1",
      aboutMe: "Before",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;

    await store.setAboutMe(id, "Ten");
    const aboutMe = await store.findAboutMe(id);
    const user = await store.findUserById(id);

    expect(aboutMe).toBe("Ten");
    expect(user).toMatchObject({ passwordHash: "h1", tokenVersion: 0 });
  });
  it("STORE-11: an unknown user has no About Me", async () => {
    const found = await store.findAboutMe(randomUUID());

    expect(found).toBeUndefined();
  });

  it("STORE-13: migrate on an empty database creates the tables as before", async () => {
    const url = await freshDatabase("store13_empty");
    const empty = createPostgresAccountStore(url);

    await empty.migrate();
    const inserted = await empty.insertUser({
      name: "Store Thirteen",
      email: "store13@example.com",
      passwordHash: "h1",
      aboutMe: "Thirteen",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;
    const expiresAt = new Date("2026-11-28T12:00:00.000Z");
    await empty.insertVerification({
      userId: id,
      tokenHash: "t13",
      expiresAt,
    });
    const found = await empty.findUserById(id);
    const aboutMe = await empty.findAboutMe(id);
    const verification = await empty.takeVerification("t13");
    await empty.close();
    await dropDatabase("store13_empty");

    expect(found).toEqual({
      id,
      name: "Store Thirteen",
      email: "store13@example.com",
      passwordHash: "h1",
      tokenVersion: 0,
      emailVerified: false,
    });
    expect(aboutMe).toBe("Thirteen");
    expect(verification).toEqual({ userId: id, expiresAt });
  });

  it("STORE-14: migrate upgrades an older users table", async () => {
    const url = await freshDatabase("store14_older");
    const older = postgres(url, { max: 1, onnotice: () => undefined });
    await older`
      create table users (
        id uuid primary key default gen_random_uuid(),
        name text not null,
        email text not null unique,
        password_hash text not null,
        token_version integer not null default 0
      )
    `;
    const [row] = await older<{ id: string }[]>`
      insert into users (name, email, password_hash)
      values ('Store Fourteen', 'store14@example.com', 'h1')
      returning id
    `;
    await older.end({ timeout: 5 });
    const id = row?.id ?? "";
    const upgraded = createPostgresAccountStore(url);

    await upgraded.migrate();
    const found = await upgraded.findUserById(id);
    const aboutMe = await upgraded.findAboutMe(id);
    await upgraded.close();
    await dropDatabase("store14_older");

    expect(found).toEqual({
      id,
      name: "Store Fourteen",
      email: "store14@example.com",
      passwordHash: "h1",
      tokenVersion: 0,
      emailVerified: false,
    });
    expect(aboutMe).toBe("");
  });

  it("STORE-15: storing a verification deletes the user's expired ones", async () => {
    const a = await store.insertUser({
      name: "Store Fifteen A",
      email: "store15a@example.com",
      passwordHash: "h1",
    });
    const b = await store.insertUser({
      name: "Store Fifteen B",
      email: "store15b@example.com",
      passwordHash: "h1",
    });
    const idA = a === "email_taken" ? "" : a.id;
    const idB = b === "email_taken" ? "" : b.id;
    const hour = 60 * 60 * 1000;
    const anHourAgo = new Date(Date.now() - hour);
    const tomorrow = new Date(Date.now() + 24 * hour);
    await store.insertVerification({
      userId: idA,
      tokenHash: "old",
      expiresAt: anHourAgo,
    });
    await store.insertVerification({
      userId: idA,
      tokenHash: "live",
      expiresAt: tomorrow,
    });
    await store.insertVerification({
      userId: idB,
      tokenHash: "b-old",
      expiresAt: anHourAgo,
    });

    await store.insertVerification({
      userId: idA,
      tokenHash: "new",
      expiresAt: tomorrow,
    });
    const old = await store.takeVerification("old");
    const live = await store.takeVerification("live");
    const fresh = await store.takeVerification("new");
    const otherUsers = await store.takeVerification("b-old");

    expect(old).toBeUndefined();
    expect(live).toEqual({ userId: idA, expiresAt: tomorrow });
    expect(fresh).toEqual({ userId: idA, expiresAt: tomorrow });
    expect(otherUsers).toEqual({ userId: idB, expiresAt: anHourAgo });
  });

  /** Creates an empty database on the test server, and returns its URL. */
  async function freshDatabase(name: string): Promise<string> {
    await dropDatabase(name);
    const admin = postgres(services?.databaseUrl ?? "", {
      max: 1,
      onnotice: () => undefined,
    });
    await admin`create database ${admin(name)}`;
    await admin.end({ timeout: 5 });
    const url = new URL(services?.databaseUrl ?? "");
    url.pathname = `/${name}`;
    return url.toString();
  }

  /** Drops a database that freshDatabase made, if it is there. */
  async function dropDatabase(name: string): Promise<void> {
    const admin = postgres(services?.databaseUrl ?? "", {
      max: 1,
      onnotice: () => undefined,
    });
    await admin`drop database if exists ${admin(name)} with (force)`;
    await admin.end({ timeout: 5 });
  }

  it("STORE-16: setName replaces the name and nothing else", async () => {
    const first = await store.insertUser({
      name: "Store Sixteen",
      email: "store16@example.com",
      passwordHash: "h1",
      aboutMe: "Sixteen",
    });
    const second = await store.insertUser({
      name: "Store Sixteen B",
      email: "store16b@example.com",
      passwordHash: "h2",
    });
    const idFirst = first === "email_taken" ? "" : first.id;
    const idSecond = second === "email_taken" ? "" : second.id;

    await store.setName(idFirst, "New Name");
    const foundFirst = await store.findUserById(idFirst);
    const foundSecond = await store.findUserById(idSecond);
    const aboutMe = await store.findAboutMe(idFirst);

    expect(foundFirst).toEqual({
      id: idFirst,
      name: "New Name",
      email: "store16@example.com",
      passwordHash: "h1",
      tokenVersion: 0,
      emailVerified: false,
    });
    expect(foundSecond).toEqual(second);
    expect(aboutMe).toBe("Sixteen");
  });

  /** Tomorrow (UTC) at the given hour, on the hour. */
  function tomorrowAt(hour: number): Date {
    const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
    date.setUTCHours(hour, 0, 0, 0);
    return date;
  }

  it("STORE-17: a verification is stored only while the user has room", async () => {
    const a = await store.insertUser({
      name: "Store Seventeen A",
      email: "store17a@example.com",
      passwordHash: "h1",
    });
    const b = await store.insertUser({
      name: "Store Seventeen B",
      email: "store17b@example.com",
      passwordHash: "h1",
    });
    const idA = a === "email_taken" ? "" : a.id;
    const idB = b === "email_taken" ? "" : b.id;
    const noon = tomorrowAt(12);
    const eleven = tomorrowAt(11);
    await store.insertVerification({
      userId: idA,
      tokenHash: "one",
      expiresAt: noon,
    });
    await store.insertVerification({
      userId: idA,
      tokenHash: "two",
      expiresAt: eleven,
    });
    await store.insertVerification({
      userId: idB,
      tokenHash: "b-one",
      expiresAt: noon,
    });

    const three = await store.insertVerificationWithin({
      userId: idA,
      tokenHash: "three",
      expiresAt: noon,
      max: 1,
      expiresAfter: eleven,
    });
    const takenThree = await store.takeVerification("three");
    const four = await store.insertVerificationWithin({
      userId: idA,
      tokenHash: "four",
      expiresAt: noon,
      max: 2,
      expiresAfter: eleven,
    });
    const takenFour = await store.takeVerification("four");

    expect(three).toBe(false);
    expect(takenThree).toBeUndefined();
    expect(four).toBe(true);
    expect(takenFour?.userId).toBe(idA);
  });

  it("STORE-18: calls at the same time cannot pass the limit together", async () => {
    const inserted = await store.insertUser({
      name: "Store Eighteen",
      email: "store18@example.com",
      passwordHash: "h1",
    });
    const id = inserted === "email_taken" ? "" : inserted.id;
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const hashes = Array.from({ length: 10 }, (_, i) => `store18-${String(i)}`);

    const stored = await Promise.all(
      hashes.map((tokenHash) =>
        store.insertVerificationWithin({
          userId: id,
          tokenHash,
          expiresAt: tomorrow,
          max: 4,
          expiresAfter: now,
        }),
      ),
    );
    const taken: boolean[] = [];
    for (const tokenHash of hashes) {
      taken.push((await store.takeVerification(tokenHash)) !== undefined);
    }

    expect(stored.filter(Boolean)).toHaveLength(4);
    expect(taken).toEqual(stored);
  });

  const at = (time: string) => new Date(`2026-12-21T${time}Z`);

  /** The STORE-19 scenario, on a migrated store with no failures. */
  async function checkCountsAfterATime(db: PostgresAccountStore) {
    for (const time of ["12:00:00.000", "12:10:00.000", "12:20:00.000"]) {
      await db.insertLoginFailure("a@example.com", at(time));
    }
    await db.insertLoginFailure("b@example.com", at("12:20:00.000"));
    return {
      atTen: await db.countLoginFailures("a@example.com", at("12:10:00.000")),
      justBefore: await db.countLoginFailures(
        "a@example.com",
        at("12:09:59.999"),
      ),
      other: await db.countLoginFailures("c@example.com", at("12:00:00.000")),
    };
  }

  /** The STORE-20 scenario, on a migrated store with no failures. */
  async function checkClearOneEmail(db: PostgresAccountStore) {
    for (const email of ["a@example.com", "b@example.com"]) {
      await db.insertLoginFailure(email, at("12:00:00.000"));
      await db.insertLoginFailure(email, at("12:01:00.000"));
    }
    await db.clearLoginFailures("a@example.com");
    const epoch = new Date("1970-01-01T00:00:00.000Z");
    return {
      a: await db.countLoginFailures("a@example.com", epoch),
      b: await db.countLoginFailures("b@example.com", epoch),
    };
  }

  const olderUsers = `
    create table users (
      id uuid primary key default gen_random_uuid(),
      name text not null,
      email text not null unique,
      password_hash text not null,
      token_version integer not null default 0
    )
  `;

  /**
   * Runs body on a store migrated either from nothing or from an older
   * populated users table, and checks the user survived the upgrade.
   */
  async function onEachPath(
    name: string,
    body: (
      db: PostgresAccountStore,
      path: string,
      url: string,
    ) => Promise<void>,
  ) {
    for (const path of ["fresh", "upgraded"]) {
      const dbName = `${name}_${path}`;
      const url = await freshDatabase(dbName);
      let id = "";
      if (path === "upgraded") {
        const older = postgres(url, { max: 1, onnotice: () => undefined });
        await older.unsafe(olderUsers);
        const [row] = await older<{ id: string }[]>`
          insert into users (name, email, password_hash)
          values ('Store Old', 'storeold@example.com', 'h1')
          returning id
        `;
        id = row?.id ?? "";
        await older.end({ timeout: 5 });
      }
      const db = createPostgresAccountStore(url);
      try {
        await db.migrate();
        if (path === "upgraded") {
          expect((await db.findUserById(id))?.email).toBe(
            "storeold@example.com",
          );
        }
        await body(db, path, url);
      } finally {
        await db.close();
        await dropDatabase(dbName);
      }
    }
  }

  it("STORE-19: login failures are counted after a time, by email", async () => {
    await onEachPath("store19", async (db) => {
      const counts = await checkCountsAfterATime(db);

      expect(counts.atTen).toBe(1);
      expect(counts.justBefore).toBe(2);
      expect(counts.other).toBe(0);
    });
  });

  it("STORE-20: clearing removes one email's failures only", async () => {
    await onEachPath("store20", async (db) => {
      const counts = await checkClearOneEmail(db);

      expect(counts.a).toBe(0);
      expect(counts.b).toBe(2);
    });
  });

  it("STORE-21: migrate creates the login failures table", async () => {
    await onEachPath("store21", async (db, path, url) => {
      const counts = await checkCountsAfterATime(db);
      const admin = postgres(url, { max: 1, onnotice: () => undefined });
      const rows = await admin<{ column_name: string }[]>`
        select column_name from information_schema.columns
        where table_name = 'login_failures'
      `;
      await admin.end({ timeout: 5 });
      const columns = rows.map((row) => row.column_name).sort();

      expect([path, counts]).toEqual([
        path,
        { atTen: 1, justBefore: 2, other: 0 },
      ]);
      expect(columns).toEqual(["at", "email"]);
    });
  });
});

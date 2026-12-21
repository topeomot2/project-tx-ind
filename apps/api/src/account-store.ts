import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import type { AccountStore, StoredUser } from "./accounts.ts";
import { migrationOrder } from "./migrations.ts";

/** apps/api/migrations/: the .sql files that migrate() runs. */
const migrationsFolder = new URL("../migrations/", import.meta.url);

/** The Postgres adapter for AccountStore, plus table setup and shutdown. */
export interface PostgresAccountStore extends AccountStore {
  /**
   * Creates the tables and columns if they are missing. Safe to run at
   * every start.
   */
  migrate(): Promise<void>;
  /** Closes all connections. */
  close(): Promise<void>;
}

/** A row of the users table. */
interface Row {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  token_version: number;
  email_verified: boolean;
}

function toStoredUser(row: Row): StoredUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    tokenVersion: row.token_version,
    emailVerified: row.email_verified,
  };
}

/** See specs/modules/account-store.md. Connects lazily, on first use. */
export function createPostgresAccountStore(url: string): PostgresAccountStore {
  const sql = postgres(url, {
    max: 5,
    connect_timeout: 2,
    onnotice: () => undefined,
  });

  return {
    async migrate() {
      for (const name of migrationOrder(await readdir(migrationsFolder))) {
        await sql.file(fileURLToPath(new URL(name, migrationsFolder)));
      }
    },
    async close() {
      await sql.end({ timeout: 5 });
    },
    ...queries(sql),
    async inOneStep(work) {
      // A plain transaction: if work throws, Postgres keeps none of it.
      const result = await sql.begin(async (tx) => ({
        value: await work(inTransaction(tx)),
      }));
      return result.value;
    },
  };
}

/** The pool, or one transaction of it. */
type Query = postgres.Sql | postgres.TransactionSql;

/** Runs `work` as one step: a transaction, or a savepoint inside one. */
async function atomically<T>(
  q: Query,
  work: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return "savepoint" in q ? q.savepoint(work) : q.begin(work);
}

/** The store bound to one transaction: what inOneStep's work is given. */
function inTransaction(tx: postgres.TransactionSql): AccountStore {
  return {
    ...queries(tx),
    // A savepoint: if work throws, its writes go even when the caller
    // catches the error and the outer transaction commits.
    inOneStep: (work) => tx.savepoint((sp) => work(inTransaction(sp))),
  };
}

/** Every AccountStore query, against the pool or one transaction. */
function queries(sql: Query): Omit<AccountStore, "inOneStep"> {
  return {
    async insertUser({ name, email, passwordHash, aboutMe = "" }) {
      const rows = await sql<Row[]>`
        insert into users (name, email, password_hash, about_me)
        values (${name}, ${email}, ${passwordHash}, ${aboutMe})
        on conflict (email) do nothing
        returning *
      `;
      const [row] = rows;
      return row === undefined ? "email_taken" : toStoredUser(row);
    },
    async findUserByEmail(email) {
      const [row] = await sql<
        Row[]
      >`select * from users where email = ${email}`;
      return row && toStoredUser(row);
    },
    async findUserById(id) {
      const [row] = await sql<Row[]>`select * from users where id = ${id}`;
      return row && toStoredUser(row);
    },
    async setPasswordHash(userId, passwordHash) {
      const [row] = await sql<Row[]>`
        update users
        set password_hash = ${passwordHash}, token_version = token_version + 1
        where id = ${userId}
        returning *
      `;
      if (row === undefined) {
        throw new Error(`No user ${userId}`);
      }
      return toStoredUser(row);
    },
    async endSessions(userId) {
      const [row] = await sql<Row[]>`
        update users
        set token_version = token_version + 1
        where id = ${userId}
        returning *
      `;
      if (row === undefined) {
        throw new Error(`No user ${userId}`);
      }
      return toStoredUser(row);
    },
    async markEmailVerified(userId) {
      await sql`update users set email_verified = true where id = ${userId}`;
    },
    async insertVerification({ userId, tokenHash, expiresAt }) {
      await sql`
        with expired as (
          delete from email_verifications
          where user_id = ${userId} and expires_at < now()
        )
        insert into email_verifications (token_hash, user_id, expires_at)
        values (${tokenHash}, ${userId}, ${expiresAt})
      `;
    },
    async insertVerificationWithin({
      userId,
      tokenHash,
      expiresAt,
      max,
      expiresAfter,
    }) {
      // Locking the user's row makes counting and storing one step: calls
      // at the same time for one user wait for each other.
      return await atomically(sql, async (tx) => {
        await tx`select id from users where id = ${userId} for update`;
        const [row] = await tx<{ count: number }[]>`
          select count(*)::int as count from email_verifications
          where user_id = ${userId} and expires_at > ${expiresAfter}
        `;
        if ((row?.count ?? 0) >= max) {
          return false;
        }
        await tx`
          with expired as (
            delete from email_verifications
            where user_id = ${userId} and expires_at < now()
          )
          insert into email_verifications (token_hash, user_id, expires_at)
          values (${tokenHash}, ${userId}, ${expiresAt})
        `;
        return true;
      });
    },
    async insertPasswordReset({ userId, tokenHash, expiresAt }) {
      await sql`
        insert into password_resets (token_hash, user_id, expires_at)
        values (${tokenHash}, ${userId}, ${expiresAt})
      `;
    },
    async takePasswordReset(tokenHash) {
      // One statement: the link and every other link of its user go together.
      const [row] = await sql<{ user_id: string; expires_at: Date }[]>`
        with taken as (
          select user_id, expires_at from password_resets
          where token_hash = ${tokenHash}
        ),
        deleted as (
          delete from password_resets
          where user_id in (select user_id from taken)
          returning token_hash
        )
        select taken.user_id, taken.expires_at from taken
        where exists (
          select 1 from deleted where deleted.token_hash = ${tokenHash}
        )
      `;
      return row && { userId: row.user_id, expiresAt: row.expires_at };
    },
    async takeVerification(tokenHash) {
      const [row] = await sql<{ user_id: string; expires_at: Date }[]>`
        delete from email_verifications
        where token_hash = ${tokenHash}
        returning user_id, expires_at
      `;
      return row && { userId: row.user_id, expiresAt: row.expires_at };
    },
    async findAboutMe(userId) {
      const [row] = await sql<{ about_me: string }[]>`
        select about_me from users where id = ${userId}
      `;
      return row?.about_me;
    },
    async setAboutMe(userId, aboutMe) {
      await sql`update users set about_me = ${aboutMe} where id = ${userId}`;
    },
    async setName(userId, name) {
      await sql`update users set name = ${name} where id = ${userId}`;
    },
    async insertLoginFailure(email, at) {
      await sql`insert into login_failures (email, at) values (${email}, ${at})`;
    },
    async countLoginFailures(email, since) {
      const [row] = await sql<{ count: number }[]>`
        select count(*)::int as count from login_failures
        where email = ${email} and at > ${since}
      `;
      return row?.count ?? 0;
    },
    async clearLoginFailures(email) {
      await sql`delete from login_failures where email = ${email}`;
    },
  };
}

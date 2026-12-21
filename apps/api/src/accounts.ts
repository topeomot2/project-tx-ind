import type {
  AboutMe,
  ChangePasswordRequest,
  LogInRequest,
  RegisterRequest,
  Session,
  UpdateAboutMeRequest,
  UpdateNameRequest,
  User,
} from "@repo/contracts";
import { randomUUID } from "node:crypto";
import { sign, verify } from "hono/jwt";
import { z } from "zod";
import type { PasswordHasher } from "./password.ts";

const sessionSeconds = 24 * 60 * 60;

/** Failed log ins for one email within this window hold it back. */
const failureWindowMs = 15 * 60 * 1000;
/** This many failures within the window hold an email back. */
const maxFailures = 5;

/** The token claims accounts relies on. */
const ClaimsSchema = z.object({
  sub: z.string(),
  ver: z.number().int(),
  exp: z.number(),
});

/** The outcome of an operation that can fail in an expected way. */
export type Result<T, E extends string> =
  { ok: true; value: T } | { ok: false; code: E };

/** A user as the store keeps one. */
export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  /** Bumped on every password change; tokens carry the version they had. */
  tokenVersion: number;
  /** True once the user has used a verification link. */
  emailVerified: boolean;
}

/** What accounts needs from storage. The seam for tests. */
export interface AccountStore {
  /**
   * Adds a user with a new UUID, tokenVersion 0 and emailVerified false.
   * A missing aboutMe is stored as "".
   */
  insertUser(user: {
    name: string;
    email: string;
    passwordHash: string;
    aboutMe?: string;
  }): Promise<StoredUser | "email_taken">;
  /** Exact match on the stored (lowercased) email. */
  findUserByEmail(email: string): Promise<StoredUser | undefined>;
  findUserById(id: string): Promise<StoredUser | undefined>;
  /** Replaces the hash and adds 1 to tokenVersion. */
  setPasswordHash(userId: string, passwordHash: string): Promise<StoredUser>;
  /** Adds 1 to tokenVersion and keeps the hash. */
  endSessions(userId: string): Promise<StoredUser>;
  /** Sets emailVerified to true. */
  markEmailVerified(userId: string): Promise<void>;
  /** Stores one verification link, by the hash of its token. */
  insertVerification(verification: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  /**
   * Stores one link, as insertVerification does, only if the user has fewer
   * than `max` stored links whose expiresAt is later than `expiresAfter`;
   * returns whether it stored it. Counting and storing are one step, so
   * calls at the same time cannot both take the last place.
   */
  insertVerificationWithin(verification: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    max: number;
    expiresAfter: Date;
  }): Promise<boolean>;
  /** Deletes a stored link and returns it, or undefined if there is none. */
  takeVerification(
    tokenHash: string,
  ): Promise<{ userId: string; expiresAt: Date } | undefined>;
  /** The user's About Me ("" if none), or undefined for an unknown user. */
  findAboutMe(userId: string): Promise<string | undefined>;
  /** Replaces the About Me; changes nothing else, tokenVersion included. */
  setAboutMe(userId: string, aboutMe: string): Promise<void>;
  /** Replaces the name; changes nothing else, tokenVersion included. */
  setName(userId: string, name: string): Promise<void>;
  /** Stores one failed log in for `email` (already lowercased) at `at`. */
  insertLoginFailure(email: string, at: Date): Promise<void>;
  /** The number of failures stored for `email` later than `since`. */
  countLoginFailures(email: string, since: Date): Promise<number>;
  /** Deletes every failure stored for `email`; other emails keep theirs. */
  clearLoginFailures(email: string): Promise<void>;
  /** Stores one password reset link, by the hash of its token. */
  insertPasswordReset(reset: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  /**
   * If the link is stored, deletes it and every other reset link of the
   * same user, and returns it; otherwise undefined.
   */
  takePasswordReset(
    tokenHash: string,
  ): Promise<{ userId: string; expiresAt: Date } | undefined>;
  /**
   * Runs `work` against the store as one step: if it throws, nothing it
   * wrote is kept. A password reset uses it, so a failure part way never
   * leaves the link used up with the old password still in place.
   */
  inOneStep<T>(work: (store: AccountStore) => Promise<T>): Promise<T>;
}

export interface Accounts {
  register(request: RegisterRequest): Promise<Result<User, "email_taken">>;
  logIn(
    request: LogInRequest,
  ): Promise<Result<Session, "invalid_credentials" | "email_not_verified">>;
  /** The user a token belongs to, or undefined if it is not valid now. */
  authenticate(token: string): Promise<User | undefined>;
  changePassword(
    token: string,
    request: ChangePasswordRequest,
  ): Promise<Result<Session, "unauthenticated" | "invalid_credentials">>;
  /** Ends every token of the token's user. */
  logOut(token: string): Promise<Result<null, "unauthenticated">>;
  /** The token's user's name and About Me. */
  aboutMe(token: string): Promise<Result<AboutMe, "unauthenticated">>;
  /** Replaces the token's user's About Me; every token keeps working. */
  updateAboutMe(
    token: string,
    request: UpdateAboutMeRequest,
  ): Promise<Result<AboutMe, "unauthenticated">>;
  /** Replaces the token's user's name; every token keeps working. */
  updateName(
    token: string,
    request: UpdateNameRequest,
  ): Promise<Result<User, "unauthenticated">>;
}

export interface AccountsDeps {
  store: AccountStore;
  now: () => Date;
  /** HS256 signing key, at least 32 characters. */
  jwtSecret: string;
  /** Hashes and checks passwords: the production hasher outside tests. */
  passwords: PasswordHasher;
}

/** Accounts over a store. See specs/modules/accounts.md. */
export function createAccounts({
  store,
  now,
  jwtSecret,
  passwords: { hashPassword, verifyPassword },
}: AccountsDeps): Accounts {
  let dummy: Promise<string> | undefined;
  /**
   * A hash no password matches, made once with the same hasher, for log
   * ins with unknown emails.
   */
  function dummyHash(): Promise<string> {
    dummy ??= hashPassword(randomUUID());
    return dummy;
  }

  /** A session for a user, valid for 24 hours from now(). */
  async function issueSession(user: StoredUser): Promise<Session> {
    const iat = Math.floor(now().getTime() / 1000);
    const exp = iat + sessionSeconds;
    const token = await sign(
      { sub: user.id, ver: user.tokenVersion, iat, exp, jti: randomUUID() },
      jwtSecret,
      "HS256",
    );
    return { token, expiresAt: new Date(exp * 1000).toISOString() };
  }

  /** The stored user a token belongs to, if the token is valid now. */
  async function userOf(token: string): Promise<StoredUser | undefined> {
    let payload: unknown;
    try {
      // Expiry is checked against now() below, not the real clock.
      payload = await verify(token, jwtSecret, {
        alg: "HS256",
        exp: false,
        iat: false,
        nbf: false,
      });
    } catch {
      return undefined;
    }
    const claims = ClaimsSchema.safeParse(payload);
    if (!claims.success || now().getTime() >= claims.data.exp * 1000) {
      return undefined;
    }
    const user = await store.findUserById(claims.data.sub);
    return user?.tokenVersion === claims.data.ver ? user : undefined;
  }

  return {
    async register({ name, email, password, aboutMe = "" }) {
      const stored = await store.insertUser({
        name,
        email: email.toLowerCase(),
        passwordHash: await hashPassword(password),
        aboutMe,
      });
      if (stored === "email_taken") {
        return { ok: false, code: "email_taken" };
      }
      return { ok: true, value: toUser(stored) };
    },
    async logIn({ email, password }) {
      const lowered = email.toLowerCase();
      const at = now();
      const since = new Date(at.getTime() - failureWindowMs);
      if ((await store.countLoginFailures(lowered, since)) >= maxFailures) {
        return { ok: false, code: "invalid_credentials" };
      }
      const user = await store.findUserByEmail(lowered);
      // Same hashing work for an unknown email, so timing does not tell.
      const matches = await verifyPassword(
        password,
        user?.passwordHash ?? (await dummyHash()),
      );
      if (user === undefined || !matches) {
        await store.insertLoginFailure(lowered, at);
        return { ok: false, code: "invalid_credentials" };
      }
      await store.clearLoginFailures(lowered);
      if (!user.emailVerified) {
        return { ok: false, code: "email_not_verified" };
      }
      return { ok: true, value: await issueSession(user) };
    },
    async authenticate(token) {
      const user = await userOf(token);
      return user && toUser(user);
    },
    async changePassword(token, { currentPassword, newPassword }) {
      const user = await userOf(token);
      if (user === undefined) {
        return { ok: false, code: "unauthenticated" };
      }
      if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        return { ok: false, code: "invalid_credentials" };
      }
      const updated = await store.setPasswordHash(
        user.id,
        await hashPassword(newPassword),
      );
      return { ok: true, value: await issueSession(updated) };
    },
    async logOut(token) {
      const user = await userOf(token);
      if (user === undefined) {
        return { ok: false, code: "unauthenticated" };
      }
      await store.endSessions(user.id);
      return { ok: true, value: null };
    },
    async aboutMe(token) {
      const user = await userOf(token);
      if (user === undefined) {
        return { ok: false, code: "unauthenticated" };
      }
      const aboutMe = (await store.findAboutMe(user.id)) ?? "";
      return { ok: true, value: { name: user.name, aboutMe } };
    },
    async updateAboutMe(token, { aboutMe }) {
      const user = await userOf(token);
      if (user === undefined) {
        return { ok: false, code: "unauthenticated" };
      }
      await store.setAboutMe(user.id, aboutMe);
      return { ok: true, value: { name: user.name, aboutMe } };
    },
    async updateName(token, { name }) {
      const user = await userOf(token);
      if (user === undefined) {
        return { ok: false, code: "unauthenticated" };
      }
      await store.setName(user.id, name);
      return { ok: true, value: toUser({ ...user, name }) };
    },
  };
}

/** A stored user as callers see one: never the hash. */
function toUser({ id, name, email }: StoredUser): User {
  return { id, name, email };
}

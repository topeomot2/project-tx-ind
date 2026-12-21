import { randomUUID } from "node:crypto";
import type { AccountStore, StoredUser } from "../accounts.ts";

/**
 * In-memory adapter for the AccountStore seam, shared by the accounts and
 * verification unit and property tests. Records every value it is given in
 * `received`, so a test can check that no password or token reaches the
 * store (ACC-11, EVER-6).
 *
 * `verifyOnInsert: true` stores new users as verified, as if they had used
 * their link, for tests about logging in rather than verifying.
 *
 * Locked like the tests: only spec and test work changes it.
 */
/** Puts a table back as a copy of it was. */
function restore<K, V>(table: Map<K, V>, copy: Map<K, V>): void {
  table.clear();
  for (const [key, value] of copy) table.set(key, value);
}

export function fakeAccountStore({
  verifyOnInsert = false,
} = {}): AccountStore & {
  received: unknown[];
} {
  const users = new Map<string, StoredUser>();
  const verifications = new Map<string, { userId: string; expiresAt: Date }>();
  const aboutMes = new Map<string, string>();
  const received: unknown[] = [];
  const loginFailures: { email: string; at: Date }[] = [];
  const passwordResets = new Map<string, { userId: string; expiresAt: Date }>();

  function update(userId: string, change: Partial<StoredUser>) {
    const found = users.get(userId);
    if (found === undefined) {
      return Promise.reject(new Error(`No user ${userId}`));
    }
    const updated = { ...found, ...change };
    users.set(userId, updated);
    return Promise.resolve({ ...updated });
  }

  return {
    received,
    insertUser(user) {
      received.push(user);
      if ([...users.values()].some((u) => u.email === user.email)) {
        return Promise.resolve("email_taken");
      }
      const { aboutMe = "", ...fields } = user;
      const stored = {
        ...fields,
        id: randomUUID(),
        tokenVersion: 0,
        emailVerified: verifyOnInsert,
      };
      users.set(stored.id, stored);
      aboutMes.set(stored.id, aboutMe);
      return Promise.resolve({ ...stored });
    },
    findUserByEmail(email) {
      received.push(email);
      const found = [...users.values()].find((u) => u.email === email);
      return Promise.resolve(found && { ...found });
    },
    findUserById(id) {
      received.push(id);
      const found = users.get(id);
      return Promise.resolve(found && { ...found });
    },
    setPasswordHash(userId, passwordHash) {
      received.push(userId, passwordHash);
      const tokenVersion = (users.get(userId)?.tokenVersion ?? 0) + 1;
      return update(userId, { passwordHash, tokenVersion });
    },
    endSessions(userId) {
      received.push(userId);
      const tokenVersion = (users.get(userId)?.tokenVersion ?? 0) + 1;
      return update(userId, { tokenVersion });
    },
    async markEmailVerified(userId) {
      received.push(userId);
      await update(userId, { emailVerified: true });
    },
    insertVerification(verification) {
      received.push(verification);
      verifications.set(verification.tokenHash, {
        userId: verification.userId,
        expiresAt: verification.expiresAt,
      });
      return Promise.resolve();
    },
    insertVerificationWithin(verification) {
      received.push(verification);
      const { userId, tokenHash, expiresAt, max, expiresAfter } = verification;
      const counted = [...verifications.values()].filter(
        (stored) =>
          stored.userId === userId &&
          stored.expiresAt.getTime() > expiresAfter.getTime(),
      ).length;
      if (counted >= max) {
        return Promise.resolve(false);
      }
      verifications.set(tokenHash, { userId, expiresAt });
      return Promise.resolve(true);
    },
    takeVerification(tokenHash) {
      received.push(tokenHash);
      const found = verifications.get(tokenHash);
      verifications.delete(tokenHash);
      return Promise.resolve(found && { ...found });
    },
    findAboutMe(userId) {
      received.push(userId);
      return Promise.resolve(aboutMes.get(userId));
    },
    setAboutMe(userId, aboutMe) {
      received.push(userId, aboutMe);
      if (!users.has(userId)) {
        return Promise.reject(new Error(`No user ${userId}`));
      }
      aboutMes.set(userId, aboutMe);
      return Promise.resolve();
    },
    async setName(userId, name) {
      received.push(userId, name);
      await update(userId, { name });
    },
    insertLoginFailure(email, at) {
      received.push(email, at);
      loginFailures.push({ email, at });
      return Promise.resolve();
    },
    countLoginFailures(email, since) {
      received.push(email, since);
      return Promise.resolve(
        loginFailures.filter(
          (failure) =>
            failure.email === email && failure.at.getTime() > since.getTime(),
        ).length,
      );
    },
    clearLoginFailures(email) {
      received.push(email);
      const kept = loginFailures.filter((failure) => failure.email !== email);
      loginFailures.splice(0, loginFailures.length, ...kept);
      return Promise.resolve();
    },
    insertPasswordReset(reset) {
      received.push(reset);
      passwordResets.set(reset.tokenHash, {
        userId: reset.userId,
        expiresAt: reset.expiresAt,
      });
      return Promise.resolve();
    },
    takePasswordReset(tokenHash) {
      received.push(tokenHash);
      const found = passwordResets.get(tokenHash);
      if (found !== undefined) {
        for (const [hash, reset] of passwordResets) {
          if (reset.userId === found.userId) {
            passwordResets.delete(hash);
          }
        }
      }
      return Promise.resolve(found && { ...found });
    },
    async inOneStep(work) {
      // Postgres runs it as a transaction; here a failure puts every table
      // back as it was, so tests see the same all-or-nothing.
      const saved = {
        users: new Map(users),
        verifications: new Map(verifications),
        aboutMes: new Map(aboutMes),
        loginFailures: [...loginFailures],
        passwordResets: new Map(passwordResets),
      };
      try {
        return await work(this);
      } catch (error) {
        restore(users, saved.users);
        restore(verifications, saved.verifications);
        restore(aboutMes, saved.aboutMes);
        restore(passwordResets, saved.passwordResets);
        loginFailures.splice(0, loginFailures.length, ...saved.loginFailures);
        throw error;
      }
    },
  };
}

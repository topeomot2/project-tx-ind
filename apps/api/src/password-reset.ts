import { createHash, randomBytes } from "node:crypto";
import type { AccountStore, Result } from "./accounts.ts";
import type { Mailer } from "./mailer.ts";
import type { PasswordHasher } from "./password.ts";

const linkMilliseconds = 60 * 60 * 1000;

/** Sends and uses password reset links. See specs/modules/password-reset.md. */
export interface PasswordReset {
  /** Emails a reset link if a user has that email, in any case; else nothing. */
  request(email: string): Promise<void>;
  /** Sets the password if the token is stored and has not expired. */
  confirm(
    token: string,
    password: string,
  ): Promise<Result<null, "invalid_token">>;
}

export interface PasswordResetDeps {
  store: AccountStore;
  mailer: Mailer;
  now: () => Date;
  /** The web app's base URL, with no trailing "/". */
  webUrl: string;
  passwords: PasswordHasher;
}

/** Safeguard: only this SHA-256 hash is stored, never the token. */
function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createPasswordReset({
  store,
  mailer,
  now,
  webUrl,
  passwords,
}: PasswordResetDeps): PasswordReset {
  return {
    async request(email) {
      const user = await store.findUserByEmail(email.toLowerCase());
      if (user === undefined) {
        return;
      }
      // Safeguard: 32 random bytes, base64url.
      const token = randomBytes(32).toString("base64url");
      await store.insertPasswordReset({
        userId: user.id,
        tokenHash: hashOf(token),
        expiresAt: new Date(now().getTime() + linkMilliseconds),
      });
      const link = `${webUrl}/reset-password?token=${token}`;
      await mailer.send({
        to: user.email,
        subject: "Reset your password",
        text: `Open this link to set a new password:\n\n${link}\n\nIt works once, for one hour.\n`,
      });
    },
    async confirm(token, password) {
      const stored = await store.takePasswordReset(hashOf(token));
      if (
        stored === undefined ||
        now().getTime() >= stored.expiresAt.getTime()
      ) {
        return { ok: false, code: "invalid_token" };
      }
      const passwordHash = await passwords.hashPassword(password);
      const user = await store.findUserById(stored.userId);
      if (user === undefined) {
        return { ok: false, code: "invalid_token" };
      }
      // The password is written last: if any step before it fails, the old
      // password still works and the user asks for a new link. A reset
      // never commits the new password while leaving the login hold.
      await store.clearLoginFailures(user.email);
      await store.setPasswordHash(user.id, passwordHash);
      return { ok: true, value: null };
    },
  };
}

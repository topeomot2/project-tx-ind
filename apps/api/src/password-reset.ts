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
      // Hashing is slow and touches no data, so it runs before the step.
      const passwordHash = await passwords.hashPassword(password);
      // One step: if any write fails, the link, the login hold and the old
      // password all stay as they were, and the same link can be used again.
      return store.inOneStep<Result<null, "invalid_token">>(async (step) => {
        const stored = await step.takePasswordReset(hashOf(token));
        if (
          stored === undefined ||
          now().getTime() >= stored.expiresAt.getTime()
        ) {
          return { ok: false, code: "invalid_token" };
        }
        const user = await step.findUserById(stored.userId);
        if (user === undefined) {
          return { ok: false, code: "invalid_token" };
        }
        await step.setPasswordHash(user.id, passwordHash);
        await step.clearLoginFailures(user.email);
        return { ok: true, value: null };
      });
    },
  };
}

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
  /** Reports failures nobody waits for, such as a "password changed" email. */
  log: (message: string) => void;
}

/** Safeguard: only this SHA-256 hash is stored, never the token. */
function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Thrown inside confirm's step so a rejected link writes nothing. */
class InvalidToken extends Error {}

export function createPasswordReset({
  store,
  mailer,
  now,
  webUrl,
  passwords,
  log,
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
      // A rejected link is thrown out of the step too, so taking it does not
      // delete the user's other, still valid, links.
      let to: string;
      try {
        to = await store.inOneStep<string>(async (step) => {
          const stored = await step.takePasswordReset(hashOf(token));
          if (
            stored === undefined ||
            now().getTime() >= stored.expiresAt.getTime()
          ) {
            throw new InvalidToken();
          }
          const user = await step.findUserById(stored.userId);
          if (user === undefined) {
            throw new InvalidToken();
          }
          await step.setPasswordHash(user.id, passwordHash);
          await step.clearLoginFailures(user.email);
          return user.email;
        });
      } catch (error) {
        if (error instanceof InvalidToken) {
          return { ok: false, code: "invalid_token" };
        }
        throw error;
      }
      // Sent after the step has committed, never inside it, so a failing
      // mailer cannot undo the change. Only the error's name is logged: an
      // SMTP refusal's message can name the recipient.
      try {
        await mailer.send({
          to,
          subject: "Your password was changed",
          text: "Your password was just changed.\n\nIf you did not do this, contact support straight away.\n",
        });
      } catch (error) {
        const name = error instanceof Error ? error.name : "unknown error";
        log(`A password changed email failed: ${name}`);
      }
      return { ok: true, value: null };
    },
  };
}

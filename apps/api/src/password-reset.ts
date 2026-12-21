import type { AccountStore, Result } from "./accounts.ts";
import type { Mailer } from "./mailer.ts";
import type { PasswordHasher } from "./password.ts";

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

export function createPasswordReset(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- stub: implementation uses the deps
  deps: PasswordResetDeps,
): PasswordReset {
  const notImplemented = () => Promise.reject(new Error("NotImplemented"));
  return { request: notImplemented, confirm: notImplemented };
}

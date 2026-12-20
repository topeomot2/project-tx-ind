import type { User } from "@repo/contracts";
import { createHash, randomBytes } from "node:crypto";
import type { AccountStore, Result } from "./accounts.ts";
import { MailRejected, type Mailer } from "./mailer.ts";

const hourMilliseconds = 60 * 60 * 1000;
const linkMilliseconds = 24 * hourMilliseconds;
/** At most this many links are sent to one user within an hour. */
const maxLinksAnHour = 5;

/** Sends and checks verification links. See specs/modules/verification.md. */
export interface Verification {
  sendLink(user: User): Promise<void>;
  verify(token: string): Promise<Result<null, "invalid_token">>;
  resend(email: string): Promise<void>;
}

export interface VerificationDeps {
  store: AccountStore;
  mailer: Mailer;
  now: () => Date;
  /** The web app's base URL, with no trailing "/". */
  webUrl: string;
}

/** Safeguard: only this hash is stored, never the token. */
function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createVerification({
  store,
  mailer,
  now,
  webUrl,
}: VerificationDeps): Verification {
  /** Stores a link for the user; with a limit, returns false if none fits. */
  async function sendLink(
    user: { id: string; email: string },
    limited = false,
  ) {
    // Safeguard: 32 random bytes, base64url.
    const token = randomBytes(32).toString("base64url");
    const at = now().getTime();
    const verification = {
      userId: user.id,
      tokenHash: hashOf(token),
      expiresAt: new Date(at + linkMilliseconds),
    };
    if (limited) {
      // A link sent within the last hour expires later than 23 hours from now.
      const stored = await store.insertVerificationWithin({
        ...verification,
        max: maxLinksAnHour,
        expiresAfter: new Date(at + linkMilliseconds - hourMilliseconds),
      });
      if (!stored) {
        return;
      }
    } else {
      await store.insertVerification(verification);
    }
    const link = `${webUrl}/verify-email?token=${token}`;
    try {
      await mailer.send({
        to: user.email,
        subject: "Verify your email",
        text: `Open this link to verify your email:\n\n${link}\n\nIt works once, for 24 hours.\n`,
      });
    } catch (error) {
      // A link whose email was certainly not sent (refused, or failed before
      // reaching the server) must not count. Any other failure may have
      // delivered it, so it stays.
      if (error instanceof MailRejected) {
        try {
          await store.takeVerification(verification.tokenHash);
        } catch {
          // Pass on the mailer's error, not the cleanup's: the link then
          // counts until it expires, which errs on the side of the limit.
        }
      }
      throw error;
    }
  }

  return {
    sendLink,
    async verify(token) {
      const stored = await store.takeVerification(hashOf(token));
      if (
        stored === undefined ||
        now().getTime() >= stored.expiresAt.getTime()
      ) {
        return { ok: false, code: "invalid_token" };
      }
      await store.markEmailVerified(stored.userId);
      return { ok: true, value: null };
    },
    async resend(email) {
      const user = await store.findUserByEmail(email.toLowerCase());
      if (user !== undefined && !user.emailVerified) {
        await sendLink(user, true);
      }
    },
  };
}

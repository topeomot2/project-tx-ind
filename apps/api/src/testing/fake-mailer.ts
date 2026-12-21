import type { Email, Mailer } from "../mailer.ts";

/** The fake mailer: `sent` holds every email sent; set `failWith` to reject. */
export type FakeMailer = Mailer & {
  sent: Email[];
  failWith: Error | undefined;
};

/**
 * In-memory adapter for the Mailer seam: keeps every email in `sent`. While
 * `failWith` is set, every send rejects with it and keeps nothing.
 *
 * Locked like the tests: only spec and test work changes it.
 */
export function fakeMailer(): FakeMailer {
  const mailer: FakeMailer = {
    sent: [],
    failWith: undefined,
    send(email) {
      if (mailer.failWith !== undefined) {
        return Promise.reject(mailer.failWith);
      }
      mailer.sent.push({ ...email });
      return Promise.resolve();
    },
  };
  return mailer;
}

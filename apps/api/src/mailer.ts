import { createTransport } from "nodemailer";

/** One plain-text email. */
export interface Email {
  to: string;
  subject: string;
  text: string;
}

/** What the api needs to send email. The seam for tests. */
export interface Mailer {
  send(email: Email): Promise<void>;
}

/**
 * The SMTP server answered that it would not take the email, so it was
 * not sent. Any other error from `send` leaves that unknown.
 */
export class MailRejected extends Error {
  constructor(cause: unknown) {
    super("The SMTP server rejected the email", { cause });
    this.name = "MailRejected";
  }
}

/** An SMTP reply of 400 or more means the server did not take the email. */
function isRejection(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "responseCode" in error &&
    typeof error.responseCode === "number" &&
    error.responseCode >= 400
  );
}

/** An SMTP Mailer. See specs/modules/mailer.md. */
export function createSmtpMailer({
  url,
  from,
}: {
  url: string;
  from: string;
}): Mailer & { close(): Promise<void> } {
  const transport = createTransport(url);
  return {
    async send({ to, subject, text }) {
      try {
        await transport.sendMail({ from, to, subject, text });
      } catch (error) {
        // Without the server's own refusal, as when the connection drops
        // after the message, the email may still have been delivered.
        throw isRejection(error) ? new MailRejected(error) : error;
      }
    },
    close() {
      transport.close();
      return Promise.resolve();
    },
  };
}

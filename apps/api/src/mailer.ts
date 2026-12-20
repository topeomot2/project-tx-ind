import { Readable } from "node:stream";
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
 * The email was certainly not sent: the SMTP server refused it, or the
 * send failed before the message reached the server. Any other error from
 * `send` leaves that unknown.
 */
export class MailRejected extends Error {
  constructor(cause: unknown) {
    super("The SMTP server did not take the email", { cause });
    this.name = "MailRejected";
  }
}

/**
 * True when the server refused the message with an SMTP reply of 400 or
 * more, such as a 554 after the message. Any other failure once the
 * message was handed over, such as a lost connection, may still have
 * delivered it.
 */
function isRefused(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const responseCode = "responseCode" in error ? error.responseCode : undefined;
  return typeof responseCode === "number" && responseCode >= 400;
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
      // The body is read only once the server has said it will take the
      // message (after DATA). A failure before that, however it shows,
      // means nothing was handed over, such as a server that hangs up
      // before its greeting.
      const progress = { handedOver: false };
      const stream = new Readable({
        read() {
          progress.handedOver = true;
          this.push(text);
          this.push(null);
        },
      });
      try {
        await transport.sendMail({ from, to, subject, text: stream });
      } catch (error) {
        // A failure before the message was handed over, or the server's
        // own refusal, means it was not sent. If the connection drops after
        // the message, the email may still have been delivered.
        throw !progress.handedOver || isRefused(error)
          ? new MailRejected(error)
          : error;
      }
    },
    close() {
      transport.close();
      return Promise.resolve();
    },
  };
}

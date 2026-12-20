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

/** Steps that fail before any message is handed to the server. */
const failsBeforeMessage = new Set([
  "EDNS",
  "ETLS",
  "EREQUIRETLS",
  "EAUTH",
  "EENVELOPE",
]);
/** Timeouts while connecting, before the server can take a message. */
const timeoutsBeforeMessage = new Set([
  "CONNECT_TIMEOUT",
  "GREETING_TIMEOUT",
  "UPGRADE_TIMEOUT",
]);
/** Socket errors that only happen while opening the connection. */
const connectErrors = new Set([
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
]);

/**
 * True when the email was certainly not sent: an SMTP reply of 400 or more,
 * or a failure before the message reached the server. A connection lost
 * later, such as after the message, may still have delivered it.
 */
function isNotSent(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const responseCode = "responseCode" in error ? error.responseCode : undefined;
  if (typeof responseCode === "number" && responseCode >= 400) {
    return true;
  }
  const code = "code" in error ? error.code : undefined;
  const originalCode = "originalCode" in error ? error.originalCode : undefined;
  const timeoutType = "timeoutType" in error ? error.timeoutType : undefined;
  return (
    (typeof code === "string" &&
      (failsBeforeMessage.has(code) || connectErrors.has(code))) ||
    (typeof originalCode === "string" && connectErrors.has(originalCode)) ||
    (code === "ETIMEDOUT" &&
      typeof timeoutType === "string" &&
      timeoutsBeforeMessage.has(timeoutType))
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
        // Only a failure known to come before the message, or the server's
        // own refusal, means it was not sent. If the connection drops after
        // the message, the email may still have been delivered.
        throw !progress.handedOver || isNotSent(error)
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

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

/**
 * Whether a server reply is 354, which asks for the message. Nodemailer
 * reports each server reply to the logger when `transactionLog` is on,
 * with `tnx: "server"`, and that is the only place it shows how far the
 * session got.
 */
function asksForMessage(entry: unknown, message: unknown): boolean {
  return (
    typeof entry === "object" &&
    entry !== null &&
    "tnx" in entry &&
    entry.tnx === "server" &&
    typeof message === "string" &&
    message.startsWith("354")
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
  return {
    async send({ to, subject, text }) {
      // Until the server answers DATA with 354, it has not been given the
      // message, so a failure before then, however it shows (a hang-up
      // before the greeting or during MAIL FROM), means it was not sent.
      // Each send has its own transport, so the replies it watches are
      // its own.
      const progress = { askedForMessage: false };
      const transport = createTransport({
        url,
        transactionLog: true,
        logger: {
          debug(entry: unknown, message: unknown) {
            if (asksForMessage(entry, message)) {
              progress.askedForMessage = true;
            }
          },
        },
      });
      try {
        await transport.sendMail({ from, to, subject, text });
      } catch (error) {
        // After 354 only the server's own refusal means it was not sent:
        // if the connection drops then, the email may have been delivered.
        throw !progress.askedForMessage || isRefused(error)
          ? new MailRejected(error)
          : error;
      } finally {
        transport.close();
      }
    },
    close() {
      return Promise.resolve();
    },
  };
}

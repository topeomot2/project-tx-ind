import { createServer, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createSmtpMailer, MailRejected } from "./mailer.ts";

/** A TCP server on a free local port that runs `onSocket` per connection. */
async function startServer(onSocket: (socket: Socket) => void) {
  const server = createServer(onSocket);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The test server has no port.");
  }
  return { server, url: `smtp://127.0.0.1:${String(address.port)}` };
}

/**
 * Answers like an SMTP server up to the end of the message, then hangs up
 * without replying, so the message may have been delivered.
 */
function hangUpAfterMessage(socket: Socket) {
  let buffered = "";
  let inData = false;
  socket.write("220 test ESMTP\r\n");
  socket.on("data", (chunk: Buffer) => {
    buffered += chunk.toString("latin1");
    for (;;) {
      if (inData) {
        if (buffered.includes("\r\n.\r\n")) {
          socket.destroy();
        }
        return;
      }
      const end = buffered.indexOf("\r\n");
      if (end === -1) {
        return;
      }
      const command = buffered.slice(0, end).toUpperCase();
      buffered = buffered.slice(end + 2);
      if (command.startsWith("EHLO")) {
        socket.write("250 test\r\n");
      } else if (command === "DATA") {
        inData = true;
        socket.write("354 go ahead\r\n");
      } else {
        socket.write("250 ok\r\n");
      }
    }
  });
}

const email = { to: "ada@example.com", subject: "Hello", text: "Body text" };
let running: Server | undefined;

afterEach(async () => {
  const server = running;
  running = undefined;
  await new Promise<void>((resolve) => {
    if (server === undefined) {
      resolve();
      return;
    }
    server.close(() => {
      resolve();
    });
  });
});

describe("smtp mailer when the server hangs up", () => {
  it("before its greeting, the email was certainly not sent", async () => {
    const { server, url } = await startServer((socket) => {
      socket.destroy();
    });
    running = server;
    const mailer = createSmtpMailer({ url, from: "no-reply@example.com" });

    await expect(mailer.send(email)).rejects.toBeInstanceOf(MailRejected);
    await mailer.close();
  });

  it("after its greeting but before the message, the email was certainly not sent", async () => {
    const { server, url } = await startServer((socket) => {
      socket.write("220 test ESMTP\r\n");
      socket.once("data", () => {
        socket.destroy();
      });
    });
    running = server;
    const mailer = createSmtpMailer({ url, from: "no-reply@example.com" });

    await expect(mailer.send(email)).rejects.toBeInstanceOf(MailRejected);
    await mailer.close();
  });

  it("after the message, the email may have been delivered", async () => {
    const { server, url } = await startServer(hangUpAfterMessage);
    running = server;
    const mailer = createSmtpMailer({ url, from: "no-reply@example.com" });

    const failure = await mailer.send(email).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(MailRejected);
    await mailer.close();
  });
});

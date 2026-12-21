import { ApiErrorSchema, SessionSchema } from "@repo/contracts";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { emailsTo, newestToken, type Email } from "./mail.ts";

const password = "correct horse battery";
const newPassword = "a brand new password";
const webURL = process.env["E2E_WEB_URL"] ?? "http://localhost:5173";
const resetSubject = "Reset your password";

const freshEmail = () => `ada-${randomUUID()}@example.com`;

/** Registers an account and verifies its email, as "Ada" in the spec. */
async function registerVerified(request: APIRequestContext, email: string) {
  const registered = await request.post("/users", {
    data: { name: "Ada Lovelace", email, password },
  });
  expect(registered.status()).toBe(201);
  const verified = await request.post("/email-verifications", {
    data: { token: await newestToken(request, email) },
  });
  expect(verified.status()).toBe(204);
}

async function logIn(
  request: APIRequestContext,
  email: string,
  withPassword = password,
) {
  return request.post("/sessions", {
    data: { email, password: withPassword },
  });
}

async function askForReset(request: APIRequestContext, email: string) {
  return request.post("/password-resets", { data: { email } });
}

async function confirmReset(
  request: APIRequestContext,
  token: string,
  withPassword: string,
) {
  return request.post("/password-resets/confirm", {
    data: { token, password: withPassword },
  });
}

async function errorCode(response: { json(): Promise<unknown> }) {
  return ApiErrorSchema.parse(await response.json()).code;
}

/** The reset emails sent to an address so far, oldest first. */
async function resetEmailsTo(request: APIRequestContext, address: string) {
  return (await emailsTo(request, address)).filter(
    (email) => email.subject === resetSubject,
  );
}

/** Waits until `count` reset emails have reached an address. */
async function waitForResetEmails(
  request: APIRequestContext,
  address: string,
  count = 1,
): Promise<Email[]> {
  await expect
    .poll(async () => (await resetEmailsTo(request, address)).length)
    .toBeGreaterThanOrEqual(count);
  return resetEmailsTo(request, address);
}

/** Every reset link in an email's text. */
function resetLinksIn(email: Email): URL[] {
  return [
    ...email.text.matchAll(/https?:\/\/\S+\/reset-password\?token=\S+/g),
  ].map(([link]) => new URL(link));
}

/** Asks for a reset for an address and returns the emailed token. */
async function resetToken(
  request: APIRequestContext,
  address: string,
): Promise<string> {
  const asked = await askForReset(request, address);
  expect(asked.status()).toBe(202);
  const [email] = await waitForResetEmails(request, address);
  const token =
    email === undefined
      ? undefined
      : resetLinksIn(email)[0]?.searchParams.get("token");
  if (token === undefined || token === null) {
    throw new Error(`No reset link sent to ${address}`);
  }
  return token;
}

/**
 * Gives a wrong, late email time to arrive before a test counts emails:
 * waits until a reset email for another account has reached Mailpit.
 */
async function settle(request: APIRequestContext) {
  const other = freshEmail();
  await registerVerified(request, other);
  await askForReset(request, other);
  await waitForResetEmails(request, other);
}

// specs/product/password-reset.md
// RESET-1 is the tracer bullet: the happy path implementation makes work first.
test("RESET-1: asking for a reset emails a link", async ({ request }) => {
  const email = freshEmail();
  await registerVerified(request, email);

  const response = await askForReset(request, email.toUpperCase());
  const emails = await waitForResetEmails(request, email);
  await settle(request);

  expect(response.status()).toBe(202);
  expect(await response.body()).toHaveLength(0);
  expect(await resetEmailsTo(request, email)).toHaveLength(1);
  expect(emails[0]?.subject).toBe(resetSubject);
  const links = emails[0] === undefined ? [] : resetLinksIn(emails[0]);
  expect(links).toHaveLength(1);
  expect(links[0]?.origin).toBe(new URL(webURL).origin);
  expect(links[0]?.pathname).toBe("/reset-password");
  expect(links[0]?.searchParams.get("token")).toBeTruthy();
});

test("RESET-2: asking does not say whether an account exists", async ({
  request,
}) => {
  const nobody = freshEmail();
  const known = freshEmail();
  await registerVerified(request, known);

  const forNobody = await askForReset(request, nobody);
  const forKnown = await askForReset(request, known);
  await waitForResetEmails(request, known);
  await settle(request);

  for (const response of [forNobody, forKnown]) {
    expect(response.status()).toBe(202);
    expect(await response.body()).toHaveLength(0);
  }
  expect(await emailsTo(request, nobody)).toHaveLength(0);
});

test("RESET-3: the link sets a new password and ends every session", async ({
  request,
}) => {
  const email = freshEmail();
  await registerVerified(request, email);
  const loggedIn = await logIn(request, email);
  const { token: sessionToken } = SessionSchema.parse(await loggedIn.json());
  const token = await resetToken(request, email);

  const response = await confirmReset(request, token, newPassword);
  const me = await request.get("/users/me", {
    headers: { authorization: `Bearer ${sessionToken}` },
  });
  const withOld = await logIn(request, email);
  const withNew = await logIn(request, email, newPassword);

  expect(response.status()).toBe(204);
  expect(await response.body()).toHaveLength(0);
  expect(me.status()).toBe(401);
  expect(withOld.status()).toBe(401);
  expect(await errorCode(withOld)).toBe("invalid_credentials");
  expect(withNew.status()).toBe(200);
  SessionSchema.parse(await withNew.json());
});

test("RESET-4: a link works once", async ({ request }) => {
  const email = freshEmail();
  await registerVerified(request, email);
  const token = await resetToken(request, email);
  const first = await confirmReset(request, token, newPassword);
  expect(first.status()).toBe(204);

  const again = await confirmReset(request, token, "another valid password");
  const unknown = await confirmReset(
    request,
    "a-token-the-api-never-sent",
    "another valid password",
  );
  const withFirst = await logIn(request, email, newPassword);

  for (const response of [again, unknown]) {
    expect(response.status()).toBe(400);
    expect(await errorCode(response)).toBe("invalid_token");
  }
  expect(withFirst.status()).toBe(200);
});

test("RESET-5: the new password must follow the password rules", async ({
  request,
}) => {
  const email = freshEmail();
  await registerVerified(request, email);
  const token = await resetToken(request, email);

  const short = await confirmReset(request, token, "too short");
  const withOld = await logIn(request, email);
  const valid = await confirmReset(request, token, newPassword);

  expect(short.status()).toBe(400);
  expect(await errorCode(short)).toBe("validation_failed");
  expect(withOld.status()).toBe(200);
  expect(valid.status()).toBe(204);
});

const changedSubject = "Your password was changed";

test('RESET-6: a reset sends a "password changed" email', async ({
  request,
}) => {
  const email = freshEmail();
  await registerVerified(request, email);
  const token = await resetToken(request, email);
  // Each test has its own address, so "emptying" Ada's mailbox is counting
  // only what arrives from here on.
  const before = (await emailsTo(request, email)).length;
  const newEmails = async () => (await emailsTo(request, email)).slice(before);

  const first = await confirmReset(request, token, newPassword);
  await expect.poll(async () => (await newEmails()).length).toBe(1);
  const again = await confirmReset(request, token, "another valid password");
  await settle(request);
  const arrived = await newEmails();

  expect(first.status()).toBe(204);
  expect(again.status()).toBe(400);
  expect(await errorCode(again)).toBe("invalid_token");
  expect(arrived).toHaveLength(1);
  expect(arrived[0]?.subject).toBe(changedSubject);
  expect(arrived[0]?.text).not.toContain("http");
  expect(arrived[0]?.text).not.toContain(token);
});

import { AboutMeSchema } from "@repo/contracts";
import {
  ApiErrorSchema,
  SessionSchema,
  UserSchema,
  type ApiError,
} from "@repo/contracts";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { newestToken } from "./mail.ts";

const password = "correct horse battery";
const newPassword = "tr0ub4dor & 3 more";

/** A fresh email for each test, so tests never share an account. */
const freshEmail = () => `ada-${randomUUID()}@example.com`;

/**
 * Registers and verifies the email through the emailed link, so the user
 * can log in (USER-4 needs a verified email since VERIFY-3).
 */
async function register(request: APIRequestContext, email: string) {
  const response = await request.post("/users", {
    data: { name: "Ada Lovelace", email, password },
  });
  if (response.status() === 201) {
    const token = await newestToken(request, email);
    const verified = await request.post("/email-verifications", {
      data: { token },
    });
    expect(verified.status()).toBe(204);
  }
  return response;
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

async function tokenFor(request: APIRequestContext, email: string) {
  const response = await logIn(request, email);
  expect(response.status()).toBe(200);
  return SessionSchema.parse(await response.json()).token;
}

async function changePassword(
  request: APIRequestContext,
  token: string | undefined,
  body: { currentPassword: string; newPassword: string },
) {
  return request.put("/users/me/password", {
    data: body,
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  });
}

async function errorCode(response: {
  json(): Promise<unknown>;
}): Promise<ApiError["code"]> {
  return ApiErrorSchema.parse(await response.json()).code;
}

test("USER-1: a new user can register", async ({ request }) => {
  const email = freshEmail();

  const response = await register(request, email);
  const body: unknown = await response.json();

  expect(response.status()).toBe(201);
  const user = UserSchema.parse(body);
  expect(user).toEqual({ id: user.id, name: "Ada Lovelace", email });
});

test("USER-2: registering an email that is taken fails", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);

  const response = await register(request, email.toUpperCase());

  expect(response.status()).toBe(409);
  expect(await errorCode(response)).toBe("email_taken");
});

/** Bodies that are not a valid RegisterRequest, for a given fresh email. */
const invalidBodies: Record<string, (email: string) => object> = {
  "a blank name": (email) => ({ name: "  ", email, password }),
  "a name over 100 characters": (email) => ({
    name: "a".repeat(101),
    email,
    password,
  }),
  "a malformed email": () => ({ name: "Ada", email: "ada", password }),
  "a 14-character password": (email) => ({
    name: "Ada",
    email,
    password: "p".repeat(14),
  }),
  "a 129-character password": (email) => ({
    name: "Ada",
    email,
    password: "p".repeat(129),
  }),
  "a missing name": (email) => ({ email, password }),
};

for (const [label, body] of Object.entries(invalidBodies)) {
  test(`USER-3: registering with ${label} fails`, async ({ request }) => {
    const email = freshEmail();

    const response = await request.post("/users", { data: body(email) });
    const later = await logIn(request, email);

    expect(response.status()).toBe(400);
    expect(await errorCode(response)).toBe("validation_failed");
    expect(later.status()).toBe(401);
  });
}

test("USER-3: registering with a body that is not JSON fails", async ({
  request,
}) => {
  const response = await request.post("/users", {
    data: "not json",
    headers: { "content-type": "application/json" },
  });

  expect(response.status()).toBe(400);
  expect(await errorCode(response)).toBe("validation_failed");
});

test("USER-4: a registered user can log in", async ({ request }) => {
  const email = freshEmail();
  await register(request, email);
  const before = Date.now();

  const response = await logIn(request, email);
  const after = Date.now();

  expect(response.status()).toBe(200);
  const session = SessionSchema.parse(await response.json());
  const day = 24 * 60 * 60 * 1000;
  const expires = Date.parse(session.expiresAt);
  // Seconds precision: a JWT's exp is in whole seconds.
  expect(expires).toBeGreaterThanOrEqual(before + day - 1000);
  expect(expires).toBeLessThanOrEqual(after + day + 1000);
  const works = await changePassword(request, session.token, {
    currentPassword: "wrong password",
    newPassword,
  });
  expect(await errorCode(works)).not.toBe("unauthenticated");
});

test("USER-5: wrong credentials do not say which part was wrong", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);

  const wrongPassword = await logIn(request, email, "not the password");
  const unknownEmail = await logIn(request, freshEmail());

  expect(wrongPassword.status()).toBe(401);
  expect(unknownEmail.status()).toBe(401);
  const first: unknown = await wrongPassword.json();
  const second: unknown = await unknownEmail.json();
  expect(ApiErrorSchema.parse(first).code).toBe("invalid_credentials");
  expect(second).toEqual(first);
});

test("USER-6: a logged-in user can change their password", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);

  const response = await changePassword(request, token, {
    currentPassword: password,
    newPassword,
  });
  const withNew = await logIn(request, email, newPassword);
  const withOld = await logIn(request, email, password);

  expect(response.status()).toBe(200);
  SessionSchema.parse(await response.json());
  expect(withNew.status()).toBe(200);
  expect(withOld.status()).toBe(401);
  expect(await errorCode(withOld)).toBe("invalid_credentials");
});

test("USER-7: changing the password needs the current password", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);

  const response = await changePassword(request, token, {
    currentPassword: "wrong password",
    newPassword,
  });
  const withOld = await logIn(request, email, password);

  expect(response.status()).toBe(401);
  expect(await errorCode(response)).toBe("invalid_credentials");
  expect(withOld.status()).toBe(200);
});

test("USER-8: changing the password needs a valid token", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);
  // Change the first signature character, so the signature is wrong.
  const at = token.lastIndexOf(".") + 1;
  const forged =
    token.slice(0, at) + (token[at] === "A" ? "B" : "A") + token.slice(at + 1);
  const body = { currentPassword: password, newPassword };

  const responses = [
    await changePassword(request, undefined, body),
    await changePassword(request, "not-a-jwt", body),
    await changePassword(request, forged, body),
  ];

  for (const response of responses) {
    expect(response.status()).toBe(401);
    expect(await errorCode(response)).toBe("unauthenticated");
  }
});

test("USER-9: changing the password ends every older token", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const t1 = await tokenFor(request, email);
  const t2 = await tokenFor(request, email);

  const response = await changePassword(request, t1, {
    currentPassword: password,
    newPassword,
  });
  const t3 = SessionSchema.parse(await response.json()).token;
  const body = { currentPassword: "wrong password", newPassword };

  for (const old of [t1, t2]) {
    const result = await changePassword(request, old, body);
    expect(result.status()).toBe(401);
    expect(await errorCode(result)).toBe("unauthenticated");
  }
  const withT3 = await changePassword(request, t3, body);
  expect(await errorCode(withT3)).toBe("invalid_credentials");
});

test("USER-10: the new password must follow the password rules", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);

  const response = await changePassword(request, token, {
    currentPassword: password,
    newPassword: "p".repeat(14),
  });
  const withOld = await logIn(request, email, password);

  expect(response.status()).toBe(400);
  expect(await errorCode(response)).toBe("validation_failed");
  expect(withOld.status()).toBe(200);
});

async function me(request: APIRequestContext, token: string | undefined) {
  return request.get("/users/me", {
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  });
}

async function logOut(request: APIRequestContext, token: string | undefined) {
  return request.delete("/users/me/sessions", {
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  });
}

test("USER-11: a logged-in user can read their own account", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);

  const response = await me(request, token);

  expect(response.status()).toBe(200);
  const user = UserSchema.parse(await response.json());
  expect(user).toEqual({ id: user.id, name: "Ada Lovelace", email });
});

test("USER-12: reading your own account needs a valid session", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);
  const at = token.lastIndexOf(".") + 1;
  const forged =
    token.slice(0, at) + (token[at] === "A" ? "B" : "A") + token.slice(at + 1);

  const responses = [
    await me(request, undefined),
    await me(request, "not-a-jwt"),
    await me(request, forged),
  ];

  for (const response of responses) {
    expect(response.status()).toBe(401);
    expect(await errorCode(response)).toBe("unauthenticated");
  }
});

test("USER-13: logging out ends every session of that user", async ({
  request,
}) => {
  const ada = freshEmail();
  const grace = freshEmail();
  await register(request, ada);
  await register(request, grace);
  const t1 = await tokenFor(request, ada);
  const t2 = await tokenFor(request, ada);
  const t3 = await tokenFor(request, grace);

  const response = await logOut(request, t1);

  expect(response.status()).toBe(204);
  expect(await response.body()).toHaveLength(0);
  for (const old of [t1, t2]) {
    const result = await me(request, old);
    expect(result.status()).toBe(401);
    expect(await errorCode(result)).toBe("unauthenticated");
  }
  expect((await me(request, t3)).status()).toBe(200);
  expect((await logIn(request, ada)).status()).toBe(200);
});

test("USER-14: logging out needs a valid session", async ({ request }) => {
  const responses = [
    await logOut(request, undefined),
    await logOut(request, "not-a-jwt"),
  ];

  for (const response of responses) {
    expect(response.status()).toBe(401);
    expect(await errorCode(response)).toBe("unauthenticated");
  }
});

// Changing the name (issue #86): "Ada" is a verified Ada Lovelace.
async function putName(
  request: APIRequestContext,
  token: string | undefined,
  body: object,
) {
  return request.put("/users/me/name", {
    data: body,
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  });
}

async function readAboutMe(request: APIRequestContext, token: string) {
  const response = await request.get("/users/me/about", {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  return AboutMeSchema.parse(await response.json());
}

async function meUser(request: APIRequestContext, token: string) {
  const response = await me(request, token);
  expect(response.status()).toBe(200);
  return UserSchema.parse(await response.json());
}

test("USER-15: a logged-in user can change their name", async ({ request }) => {
  const email = freshEmail();
  await register(request, email);
  const t1 = await tokenFor(request, email);
  const t2 = await tokenFor(request, email);
  const before = await meUser(request, t1);
  const wrote = await request.put("/users/me/about", {
    data: { aboutMe: "I write notes." },
    headers: { authorization: `Bearer ${t1}` },
  });
  expect(wrote.status()).toBe(200);

  const response = await putName(request, t1, { name: "  Ada King  " });

  expect(response.status()).toBe(200);
  const expected = { id: before.id, name: "Ada King", email };
  expect(UserSchema.parse(await response.json())).toEqual(expected);
  expect(await meUser(request, t1)).toEqual(expected);
  expect(await meUser(request, t2)).toEqual(expected);
  expect(await readAboutMe(request, t1)).toEqual({
    name: "Ada King",
    aboutMe: "I write notes.",
  });
  expect((await logIn(request, email)).status()).toBe(200);
});

test("USER-16: the new name must follow the name rules", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);

  const responses = [
    await putName(request, token, { name: "" }),
    await putName(request, token, { name: "   " }),
    await putName(request, token, { name: "a".repeat(101) }),
  ];
  const unchanged = await meUser(request, token);
  const longest = await putName(request, token, { name: "a".repeat(100) });

  for (const response of responses) {
    expect(response.status()).toBe(400);
    expect(await errorCode(response)).toBe("validation_failed");
  }
  expect(unchanged.name).toBe("Ada Lovelace");
  expect(longest.status()).toBe(200);
});

test("USER-17: changing the name cannot change anything else", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);
  const aboutBefore = await readAboutMe(request, token);

  const responses = [
    await putName(request, token, { name: "Eve", email: "eve@example.com" }),
    await putName(request, token, {
      name: "Eve",
      password: "a whole new password",
    }),
    await putName(request, token, { name: "Eve", aboutMe: "x" }),
  ];

  for (const response of responses) {
    expect(response.status()).toBe(400);
    expect(await errorCode(response)).toBe("validation_failed");
  }
  const user = await meUser(request, token);
  expect(user).toEqual({ id: user.id, name: "Ada Lovelace", email });
  expect(await readAboutMe(request, token)).toEqual(aboutBefore);
  expect((await logIn(request, email)).status()).toBe(200);
  expect((await logIn(request, email, "a whole new password")).status()).toBe(
    401,
  );
});

test("USER-18: changing the name needs a valid session", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);
  // Change the first signature character, so the signature is wrong.
  const at = token.lastIndexOf(".") + 1;
  const forged =
    token.slice(0, at) + (token[at] === "A" ? "B" : "A") + token.slice(at + 1);
  const body = { name: "Ada King" };

  const responses = [
    await putName(request, undefined, body),
    await putName(request, "not-a-jwt", body),
    await putName(request, forged, body),
  ];

  for (const response of responses) {
    expect(response.status()).toBe(401);
    expect(await errorCode(response)).toBe("unauthenticated");
  }
});

test("USER-19: a name or About Me with a null character is refused", async ({
  request,
}) => {
  const email = freshEmail();
  await register(request, email);
  const token = await tokenFor(request, email);
  const fresh = freshEmail();
  const nul = String.fromCharCode(0);

  const responses = [
    await request.post("/users", {
      data: { name: `A${nul}da`, email: fresh, password },
    }),
    await request.post("/users", {
      data: { name: "Ada", email: fresh, password, aboutMe: `x${nul}y` },
    }),
    await putName(request, token, { name: `Ada${nul}` }),
  ];

  for (const response of responses) {
    expect(response.status()).toBe(400);
    expect(await errorCode(response)).toBe("validation_failed");
  }
  const registered = await request.post("/users", {
    data: { name: "Ada", email: fresh, password },
  });
  expect(registered.status()).toBe(201);
  expect((await meUser(request, token)).name).toBe("Ada Lovelace");
});

test("USER-20: five wrong passwords hold an email back", async ({
  request,
}) => {
  const ada = freshEmail();
  const grace = freshEmail();
  await register(request, ada);
  await register(request, grace);

  const mixedCase = await logIn(request, ada.toUpperCase());
  expect(mixedCase.status()).toBe(200);

  const responses = [];
  for (let i = 0; i < 4; i++) {
    responses.push(await logIn(request, ada, "wrong password"));
  }
  responses.push(await logIn(request, ada.toUpperCase(), "wrong password"));
  responses.push(await logIn(request, ada.toUpperCase()));
  const bodies: unknown[] = [];
  for (const response of responses) {
    expect(response.status()).toBe(401);
    const body: unknown = await response.json();
    expect(ApiErrorSchema.parse(body).code).toBe("invalid_credentials");
    bodies.push(body);
  }
  const graceResponse = await logIn(request, grace);

  expect(bodies).toHaveLength(6);
  for (const body of bodies) {
    expect(body).toEqual(bodies[0]);
  }
  expect(graceResponse.status()).toBe(200);
  SessionSchema.parse(await graceResponse.json());
});

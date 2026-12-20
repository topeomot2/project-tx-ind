import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createApiClient, type ApiClient } from "./client.ts";
import { fakeFetch } from "./testing/fake-fetch.ts";

/**
 * The methods WCL-9 covers; WCL-15 covers the About Me calls, WCL-17
 * change password and WCL-19 update name.
 */
type Method = Exclude<
  keyof ApiClient,
  "aboutMe" | "updateAboutMe" | "changePassword" | "updateName"
>;

/** The statuses each method answers with a result (web-client.md). */
const expected: Record<Method, number[]> = {
  register: [201, 400, 409],
  logIn: [200, 401, 403],
  me: [200, 401],
  logOut: [204, 401],
  verifyEmail: [204, 400],
  resendVerification: [202],
};

const calls: Record<Method, (client: ApiClient) => Promise<unknown>> = {
  register: (client) =>
    client.register({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "correct horse battery",
    }),
  logIn: (client) => client.logIn({ email: "ada@example.com", password: "x" }),
  me: (client) => client.me("T"),
  logOut: (client) => client.logOut("T"),
  verifyEmail: (client) => client.verifyEmail("K"),
  resendVerification: (client) => client.resendVerification("ada@example.com"),
};

const methods = Object.keys(expected) as Method[];

describe("api client", () => {
  it("WCL-9: unexpected statuses throw", async () => {
    const cases = fc
      .tuple(fc.constantFrom(...methods), fc.integer({ min: 200, max: 599 }))
      .filter(([method, status]) => !expected[method].includes(status));

    await fc.assert(
      fc.asyncProperty(cases, async ([method, status]) => {
        // A body is only allowed with statuses that may carry one.
        const json = [204, 205, 304].includes(status)
          ? undefined
          : { code: "internal_error", message: "Something went wrong." };
        const fake = fakeFetch({ status, json });
        const client = createApiClient({ baseUrl: "/api", fetch: fake.fetch });

        await expect(calls[method](client)).rejects.toThrow(Error);
        // The request went out; the answer is what was unexpected.
        expect(fake.sent).toHaveLength(1);
      }),
    );
  });
});

describe("api client About Me calls", () => {
  it("WCL-15: unexpected statuses throw for the About Me calls", async () => {
    // The statuses each About Me call answers with a result (web-client.md).
    const aboutMeExpected = {
      aboutMe: [200, 401],
      updateAboutMe: [200, 400, 401],
    };
    const aboutMeCalls = {
      aboutMe: async (client: ApiClient) => client.aboutMe("T"),
      updateAboutMe: async (client: ApiClient) =>
        client.updateAboutMe("T", { aboutMe: "New" }),
    };
    const cases = fc
      .tuple(
        fc.constantFrom("aboutMe" as const, "updateAboutMe" as const),
        fc.integer({ min: 200, max: 599 }),
      )
      .filter(([method, status]) => !aboutMeExpected[method].includes(status));

    await fc.assert(
      fc.asyncProperty(cases, async ([method, status]) => {
        const json = [204, 205, 304].includes(status)
          ? undefined
          : { code: "internal_error", message: "Something went wrong." };
        const fake = fakeFetch({ status, json });
        const client = createApiClient({ baseUrl: "/api", fetch: fake.fetch });

        await expect(aboutMeCalls[method](client)).rejects.toThrow(Error);
        expect(fake.sent).toHaveLength(1);
      }),
    );
  });
});

describe("api client change password", () => {
  it("WCL-17: unexpected answers throw for change password", async () => {
    const isObject = (value: unknown): value is Record<string, unknown> =>
      typeof value === "object" && value !== null && !Array.isArray(value);
    const jwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlLXRoYXQtaXMtbG9uZw";
    const expiresAt = "2026-11-28T12:00:00.000Z";
    const known = ["invalid_credentials", "unauthenticated"];

    // A status not in the changePassword row: 200, 400 and 401 are.
    const otherStatus = fc
      .integer({ min: 200, max: 599 })
      .filter((status) => ![200, 400, 401].includes(status))
      .map((status) => ({
        status,
        json: [204, 205, 304].includes(status)
          ? undefined
          : { code: "internal_error", message: "Something went wrong." },
      }));
    // A 401 whose body is not an ApiError with one of the two codes.
    const otherCode = fc
      .stringMatching(/^[a-z][a-z0-9_]{0,30}$/)
      .filter((code) => !known.includes(code))
      .map((code) => ({ code, message: "No." }));
    const notApiError = fc.oneof(
      fc.constant(undefined),
      fc.constantFrom(...known).map((code) => ({ code })),
      fc.constantFrom(...known).map((code) => ({ code, message: "" })),
      fc
        .jsonValue()
        .filter(
          (body) =>
            !(
              isObject(body) &&
              typeof body["code"] === "string" &&
              known.includes(body["code"])
            ),
        ),
    );
    const bad401 = fc
      .oneof(otherCode, notApiError)
      .map((json) => ({ status: 401, json }));
    // A 200 whose body is not a Session.
    const notSession = fc.oneof(
      fc.constant(undefined),
      fc.constant({ token: "x", expiresAt }),
      fc.constant({ token: jwt, expiresAt: "tomorrow" }),
      fc.constant({ token: jwt }),
      fc.constant({ expiresAt }),
      fc.constant({ token: jwt, expiresAt, extra: 1 }),
      fc
        .jsonValue()
        .filter(
          (body) => !(isObject(body) && "token" in body && "expiresAt" in body),
        ),
    );
    const bad200 = notSession.map((json) => ({ status: 200, json }));

    await fc.assert(
      fc.asyncProperty(fc.oneof(otherStatus, bad401, bad200), async (reply) => {
        const fake = fakeFetch(reply);
        const client = createApiClient({
          baseUrl: "/api",
          fetch: fake.fetch,
        });

        await expect(
          (async () =>
            client.changePassword("T", {
              currentPassword: "correct horse battery",
              newPassword: "tr0ub4dor & 3 more",
            }))(),
        ).rejects.toThrow(Error);
        // The request went out; the answer is what was unexpected.
        expect(fake.sent).toHaveLength(1);
      }),
    );
  });
});

describe("api client update name", () => {
  it("WCL-19: unexpected answers throw for update name", async () => {
    const isObject = (value: unknown): value is Record<string, unknown> =>
      typeof value === "object" && value !== null && !Array.isArray(value);
    const id = "0b6c8d62-6f43-4f53-9c4b-3a1d8f2e9a10";

    // A status not in the updateName row: 200, 400 and 401 are.
    const otherStatus = fc
      .integer({ min: 200, max: 599 })
      .filter((status) => ![200, 400, 401].includes(status))
      .map((status) => ({
        status,
        json: [204, 205, 304].includes(status)
          ? undefined
          : { code: "internal_error", message: "Something went wrong." },
      }));
    // A 200 whose body is not a User: { id: uuid, name, email }, strict.
    const notUser = fc.oneof(
      fc.constant(undefined),
      fc.constant({ id: "not-a-uuid", name: "Ada King", email: "a@b.co" }),
      fc.constant({ id, name: "", email: "ada@example.com" }),
      fc.constant({ id, name: "Ada King", email: "not an email" }),
      fc.constant({ id, name: "Ada King" }),
      fc.constant({ name: "Ada King", email: "ada@example.com" }),
      fc.constant({
        id,
        name: "Ada King",
        email: "ada@example.com",
        passwordHash: "h1",
      }),
      fc
        .jsonValue()
        .filter(
          (body) =>
            !(
              isObject(body) &&
              "id" in body &&
              "name" in body &&
              "email" in body
            ),
        ),
    );
    const bad200 = notUser.map((json) => ({ status: 200, json }));

    await fc.assert(
      fc.asyncProperty(fc.oneof(otherStatus, bad200), async (reply) => {
        const fake = fakeFetch(reply);
        const client = createApiClient({
          baseUrl: "/api",
          fetch: fake.fetch,
        });

        await expect(
          (async () => client.updateName("T", { name: "Ada King" }))(),
        ).rejects.toThrow(Error);
        // The request went out; the answer is what was unexpected.
        expect(fake.sent).toHaveLength(1);
      }),
    );
  });
});

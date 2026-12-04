import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createApiClient, type ApiClient } from "./client.ts";
import { fakeFetch } from "./testing/fake-fetch.ts";

/**
 * The methods WCL-9 covers; WCL-15 covers the About Me calls and WCL-17
 * change password.
 */
type Method = Exclude<
  keyof ApiClient,
  "aboutMe" | "updateAboutMe" | "changePassword"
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
  it.todo("WCL-17: unexpected answers throw for change password");
});

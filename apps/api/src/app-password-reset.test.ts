// The password reset routes over a fake PasswordReset, so the HTTP layer is
// checked without a database or a mailer. RESET-1 to RESET-5 check the same
// routes end to end; these add what they cannot reach. No requirement IDs.
import { ApiErrorSchema } from "@repo/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Accounts } from "./accounts.ts";
import { createApp } from "./app.ts";
import type { PasswordReset } from "./password-reset.ts";
import type { Verification } from "./verification.ts";

const unused = () => Promise.reject(new Error("not used here"));
const accounts: Accounts = {
  register: unused,
  logIn: unused,
  authenticate: unused,
  changePassword: unused,
  logOut: unused,
  aboutMe: unused,
  updateAboutMe: unused,
  updateName: unused,
};
const verification: Verification = {
  sendLink: unused,
  verify: unused,
  resend: unused,
};

function setup(passwordReset?: PasswordReset) {
  return createApp({
    db: { isReachable: () => Promise.resolve(true), close: unused },
    accounts,
    verification,
    ...(passwordReset === undefined ? {} : { passwordReset }),
    webOrigins: [],
  });
}

function recording(
  confirmed: Awaited<ReturnType<PasswordReset["confirm"]>> = {
    ok: true,
    value: null,
  },
  request: PasswordReset["request"] = () => Promise.resolve(),
) {
  const calls: unknown[][] = [];
  const reset: PasswordReset = {
    request: (email) => {
      calls.push(["request", email]);
      return request(email);
    },
    confirm: (token, password) => {
      calls.push(["confirm", token, password]);
      return Promise.resolve(confirmed);
    },
  };
  return { reset, calls };
}

const post = (path: string, body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

const password = "a brand new password";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("password reset routes", () => {
  it("asks for a link and answers 202 with no body", async () => {
    const { reset, calls } = recording();
    const response = await setup(reset).request(
      "/password-resets",
      post("/password-resets", { email: "ADA@example.com" }),
    );
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
    expect(calls).toEqual([["request", "ADA@example.com"]]);
  });

  it("answers 202 even when sending fails, and logs the failure without the address", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    // As Nodemailer's refusal: the recipient is in the message.
    const failure = new Error("550 <ada@example.com>: mailbox closed");
    failure.name = "MailRejected";
    const { reset } = recording(undefined, () => Promise.reject(failure));
    const response = await setup(reset).request(
      "/password-resets",
      post("/password-resets", { email: "ada@example.com" }),
    );
    expect(response.status).toBe(202);
    await vi.waitFor(() => {
      expect(logged).toHaveBeenCalledWith(
        "A password reset email failed: MailRejected",
      );
    });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("example.com");
  });

  it("refuses a bad request body without asking", async () => {
    const { reset, calls } = recording();
    const response = await setup(reset).request(
      "/password-resets",
      post("/password-resets", { email: "not an email" }),
    );
    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(await response.json()).code).toBe(
      "validation_failed",
    );
    expect(calls).toEqual([]);
  });

  it("confirms with the token and password and answers 204 with no body", async () => {
    const { reset, calls } = recording();
    const response = await setup(reset).request(
      "/password-resets/confirm",
      post("/password-resets/confirm", { token: "K", password }),
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(calls).toEqual([["confirm", "K", password]]);
  });

  it("answers invalid_token when the link does not work", async () => {
    const { reset } = recording({ ok: false, code: "invalid_token" });
    const response = await setup(reset).request(
      "/password-resets/confirm",
      post("/password-resets/confirm", { token: "K", password }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: "invalid_token",
      message: "This link is not valid.",
    });
  });

  it("refuses a bad confirm body without confirming", async () => {
    const { reset, calls } = recording();
    for (const body of [{ token: "K", password: "short" }, "not json"]) {
      const response = await setup(reset).request(
        "/password-resets/confirm",
        post("/password-resets/confirm", body),
      );
      expect(response.status).toBe(400);
      expect(ApiErrorSchema.parse(await response.json()).code).toBe(
        "validation_failed",
      );
    }
    expect(calls).toEqual([]);
  });

  it("has no reset routes without a PasswordReset", async () => {
    const response = await setup().request(
      "/password-resets",
      post("/password-resets", { email: "ada@example.com" }),
    );
    expect(response.status).toBe(404);
  });
});

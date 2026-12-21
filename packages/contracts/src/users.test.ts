import { describe, expect, it } from "vitest";
import {
  AboutMeSchema,
  AboutMeTextSchema,
  ChangePasswordRequestSchema,
  LogInRequestSchema,
  NameSchema,
  RegisterRequestSchema,
  RequestPasswordResetRequestSchema,
  ResendVerificationRequestSchema,
  ResetPasswordRequestSchema,
  SessionSchema,
  UpdateAboutMeRequestSchema,
  UpdateNameRequestSchema,
  UserSchema,
  VerifyEmailRequestSchema,
} from "./index.ts";

const register = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  password: "correct horse battery",
};

/** A well-formed HS256 JWT (header, payload, signature), from jwt.io. */
const jwt =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

describe("RegisterRequestSchema", () => {
  it("UCON-1: accepts a name, an email and a password that follows the rules", () => {
    expect(RegisterRequestSchema.safeParse(register).success).toBe(true);
  });

  it.each(["ada", "ada@", "@example.com", ""])(
    "UCON-2: rejects the email %j",
    (email) => {
      const result = RegisterRequestSchema.safeParse({ ...register, email });

      expect(result.success).toBe(false);
    },
  );

  it.each([
    { length: 14, valid: false },
    { length: 15, valid: true },
    { length: 128, valid: true },
    { length: 129, valid: false },
  ])(
    "UCON-3: a password of $length characters is valid: $valid",
    ({ length, valid }) => {
      const password = "p".repeat(length);

      const result = RegisterRequestSchema.safeParse({ ...register, password });

      expect(result.success).toBe(valid);
    },
  );

  it.each(["name", "email", "password"] as const)(
    "UCON-4: rejects a body without %s",
    (field) => {
      const body = Object.fromEntries(
        Object.entries(register).filter(([key]) => key !== field),
      );

      expect(RegisterRequestSchema.safeParse(body).success).toBe(false);
    },
  );

  it("UCON-10: trims the name", () => {
    const result = RegisterRequestSchema.parse({
      ...register,
      name: "  Ada Lovelace  ",
    });

    expect(result.name).toBe("Ada Lovelace");
  });

  it.each([
    { name: "", valid: false },
    { name: "   ", valid: false },
    { name: "a".repeat(100), valid: true },
    { name: "a".repeat(101), valid: false },
  ])("UCON-10: the name $name is valid: $valid", ({ name, valid }) => {
    const result = RegisterRequestSchema.safeParse({ ...register, name });

    expect(result.success).toBe(valid);
  });

  it.each([
    { count: 14, valid: false },
    { count: 15, valid: true },
    { count: 128, valid: true },
    { count: 129, valid: false },
  ])(
    "UCON-11: a password of $count key emoji is valid: $valid",
    ({ count, valid }) => {
      const password = "🔑".repeat(count);

      const result = RegisterRequestSchema.safeParse({ ...register, password });

      expect(result.success).toBe(valid);
    },
  );
});

describe("UserSchema", () => {
  const user = {
    id: "6f1c2a4e-8b3d-4c5e-9f70-1a2b3c4d5e6f",
    name: "Ada Lovelace",
    email: "ada@example.com",
  };

  it("UCON-5: accepts an id, a name and an email", () => {
    expect(UserSchema.safeParse(user).success).toBe(true);
  });

  it("UCON-5: rejects a user with a password hash", () => {
    const result = UserSchema.safeParse({ ...user, passwordHash: "x" });

    expect(result.success).toBe(false);
  });
});

describe("LogInRequestSchema", () => {
  it("UCON-6: accepts a short password", () => {
    const result = LogInRequestSchema.safeParse({
      email: "ada@example.com",
      password: "short",
    });

    expect(result.success).toBe(true);
  });

  it("UCON-6: rejects an empty password", () => {
    const result = LogInRequestSchema.safeParse({
      email: "ada@example.com",
      password: "",
    });

    expect(result.success).toBe(false);
  });
});

describe("SessionSchema", () => {
  const session = { token: jwt, expiresAt: "2026-11-28T12:00:00.000Z" };

  it("UCON-7: accepts a JWT and an ISO time", () => {
    expect(SessionSchema.safeParse(session).success).toBe(true);
  });

  it.each([
    { ...session, token: "not-a-jwt" },
    { ...session, expiresAt: "tomorrow" },
  ])("UCON-7: rejects %j", (body) => {
    expect(SessionSchema.safeParse(body).success).toBe(false);
  });
});

describe("ChangePasswordRequestSchema", () => {
  it("UCON-8: accepts a short current password", () => {
    const result = ChangePasswordRequestSchema.safeParse({
      currentPassword: "short",
      newPassword: "p".repeat(15),
    });

    expect(result.success).toBe(true);
  });

  it("UCON-8: rejects a new password that breaks the rules", () => {
    const result = ChangePasswordRequestSchema.safeParse({
      currentPassword: "correct horse battery",
      newPassword: "p".repeat(14),
    });

    expect(result.success).toBe(false);
  });
});

describe("VerifyEmailRequestSchema", () => {
  it.each([
    { body: { token: "abc" }, valid: true },
    { body: { token: "" }, valid: false },
    { body: {}, valid: false },
    { body: { token: "t".repeat(513) }, valid: false },
  ])("UCON-12: $body is valid: $valid", ({ body, valid }) => {
    expect(VerifyEmailRequestSchema.safeParse(body).success).toBe(valid);
  });
});

describe("ResendVerificationRequestSchema", () => {
  it.each([
    { body: { email: "ada@example.com" }, valid: true },
    { body: { email: "ada" }, valid: false },
    { body: {}, valid: false },
  ])("UCON-13: $body is valid: $valid", ({ body, valid }) => {
    expect(ResendVerificationRequestSchema.safeParse(body).success).toBe(valid);
  });
});

describe("AboutMeTextSchema", () => {
  it("UCON-14: trims the outer spaces", () => {
    expect(AboutMeTextSchema.parse("  Hi  ")).toBe("Hi");
  });

  it.each([
    { label: "empty", text: "", valid: true },
    { label: "1000 letters", text: "a".repeat(1000), valid: true },
    { label: "1001 letters", text: "a".repeat(1001), valid: false },
    { label: "1000 emoji", text: "🔑".repeat(1000), valid: true },
    { label: "1001 emoji", text: "🔑".repeat(1001), valid: false },
  ])("UCON-14: $label is valid: $valid", ({ text, valid }) => {
    expect(AboutMeTextSchema.safeParse(text).success).toBe(valid);
  });
});

describe("RegisterRequestSchema with an About Me", () => {
  it.each([
    { label: "no aboutMe", body: register, valid: true },
    {
      label: "a short aboutMe",
      body: { ...register, aboutMe: "Hi" },
      valid: true,
    },
    {
      label: "a 1001-character aboutMe",
      body: { ...register, aboutMe: "a".repeat(1001) },
      valid: false,
    },
    { label: "a number", body: { ...register, aboutMe: 5 }, valid: false },
  ])("UCON-15: $label is valid: $valid", ({ body, valid }) => {
    expect(RegisterRequestSchema.safeParse(body).success).toBe(valid);
  });
});

describe("UpdateAboutMeRequestSchema", () => {
  it.each([
    { label: "aboutMe alone", body: { aboutMe: "Hi" }, valid: true },
    { label: "nothing", body: {}, valid: false },
    {
      label: "an email",
      body: { aboutMe: "Hi", email: "eve@example.com" },
      valid: false,
    },
    { label: "a name", body: { aboutMe: "Hi", name: "Eve" }, valid: false },
    {
      label: "a password",
      body: { aboutMe: "Hi", password: "a whole new password" },
      valid: false,
    },
  ])("UCON-16: $label is valid: $valid", ({ body, valid }) => {
    expect(UpdateAboutMeRequestSchema.safeParse(body).success).toBe(valid);
  });
});

describe("AboutMeSchema", () => {
  it.each([
    {
      label: "name and aboutMe",
      body: { name: "Ada Lovelace", aboutMe: "Hi" },
      valid: true,
    },
    {
      label: "an extra email",
      body: { name: "Ada Lovelace", aboutMe: "Hi", email: "ada@example.com" },
      valid: false,
    },
  ])("UCON-17: $label is valid: $valid", ({ body, valid }) => {
    expect(AboutMeSchema.safeParse(body).success).toBe(valid);
  });
});

describe("UpdateNameRequestSchema", () => {
  it("UCON-19: trims the name", () => {
    expect(UpdateNameRequestSchema.parse({ name: "  Ada King  " })).toEqual({
      name: "Ada King",
    });
  });

  it.each([
    { label: "an empty name", body: { name: "" }, valid: false },
    { label: "a name of three spaces", body: { name: "   " }, valid: false },
    { label: "100 characters", body: { name: "a".repeat(100) }, valid: true },
    { label: "101 characters", body: { name: "a".repeat(101) }, valid: false },
    { label: "no name", body: {}, valid: false },
    {
      label: "an extra email",
      body: { name: "Eve", email: "eve@example.com" },
      valid: false,
    },
  ])("UCON-19: $label is valid: $valid", ({ body, valid }) => {
    expect(UpdateNameRequestSchema.safeParse(body).success).toBe(valid);
  });
});

/** The null character, U+0000: Postgres cannot store it in a text column. */
const NUL = String.fromCharCode(0);
/** U+0001, a control character Postgres can store. */
const SOH = String.fromCharCode(1);

describe("NameSchema and AboutMeTextSchema with control characters", () => {
  it.each([
    { label: "A<NUL>da", text: `A${NUL}da`, valid: false },
    { label: "<NUL>", text: NUL, valid: false },
    { label: "Ada<NUL>", text: `Ada${NUL}`, valid: false },
    { label: "A<SOH>da", text: `A${SOH}da`, valid: true },
  ])("UCON-20: the name $label is valid: $valid", ({ text, valid }) => {
    expect(NameSchema.safeParse(text).success).toBe(valid);
  });

  it.each([
    { label: "x<NUL>y", text: `x${NUL}y`, valid: false },
    { label: "<NUL>", text: NUL, valid: false },
    { label: "x<SOH>y", text: `x${SOH}y`, valid: true },
    { label: "x\\n\\ty", text: "x\n\ty", valid: true },
  ])("UCON-20: the About Me $label is valid: $valid", ({ text, valid }) => {
    expect(AboutMeTextSchema.safeParse(text).success).toBe(valid);
  });
});

describe("RequestPasswordResetRequestSchema", () => {
  it.each([
    { label: "an email", body: { email: "ada@example.com" }, valid: true },
    { label: "no email", body: {}, valid: false },
    { label: "a bad email", body: { email: "not an email" }, valid: false },
    {
      label: "an extra key",
      body: { email: "ada@example.com", password: "x" },
      valid: false,
    },
  ])("UCON-21: $label is valid: $valid", ({ body, valid }) => {
    expect(RequestPasswordResetRequestSchema.safeParse(body).success).toBe(
      valid,
    );
  });
});

describe("ResetPasswordRequestSchema", () => {
  /** 15 characters: the shortest password the rules allow. */
  const fifteen = "a".repeat(15);

  it.each([
    {
      label: "a token and a valid password",
      body: { token: "k", password: fifteen },
      valid: true,
    },
    {
      label: "an empty token",
      body: { token: "", password: fifteen },
      valid: false,
    },
    {
      label: "a 513-character token",
      body: { token: "k".repeat(513), password: fifteen },
      valid: false,
    },
    {
      label: "a 14-character password",
      body: { token: "k", password: "a".repeat(14) },
      valid: false,
    },
    { label: "no password", body: { token: "k" }, valid: false },
  ])("UCON-22: $label is valid: $valid", ({ body, valid }) => {
    expect(ResetPasswordRequestSchema.safeParse(body).success).toBe(valid);
  });
});

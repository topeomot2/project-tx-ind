import { describe, expect, it } from "vitest";
import { registerErrors } from "./forms.ts";
import { aboutMeErrors } from "./forms.ts";
import { changePasswordErrors } from "./forms.ts";
import { nameErrors } from "./forms.ts";

const valid = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  password: "correct horse battery",
};
const nameMessage = "Enter a name of 1 to 100 characters.";
const emailMessage = "Enter a valid email address.";
const passwordMessage = "A password has 15 to 128 characters.";

describe("register form checks", () => {
  it("WFORM-1: a valid form has no messages", () => {
    expect(registerErrors(valid)).toEqual({});
  });

  it("WFORM-2: each bad field gets its message", () => {
    const errors = registerErrors({
      name: "  ",
      email: "ada",
      password: "p".repeat(14),
    });

    expect(errors).toEqual({
      name: nameMessage,
      email: emailMessage,
      password: passwordMessage,
    });
  });

  it("WFORM-3: only the bad field gets a message", () => {
    const longName = registerErrors({ ...valid, name: "a".repeat(101) });
    const longPassword = registerErrors({
      ...valid,
      password: "p".repeat(129),
    });

    expect(longName).toEqual({ name: nameMessage });
    expect(longPassword).toEqual({ password: passwordMessage });
  });

  it("WFORM-4: password length counts characters, not code units", () => {
    expect(registerErrors({ ...valid, password: "🔑".repeat(15) })).toEqual({});
  });

  it("WFORM-6: the register form checks the About Me", () => {
    const aboutMeMessage = "About me has at most 1000 characters.";

    const tooLong = registerErrors({ ...valid, aboutMe: "a".repeat(1001) });
    const longest = registerErrors({ ...valid, aboutMe: "a".repeat(1000) });
    const none = registerErrors(valid);

    expect(tooLong).toEqual({ aboutMe: aboutMeMessage });
    expect(longest).toEqual({});
    expect(none).toEqual({});
  });
  it("WFORM-7: the About Me form checks the length", () => {
    const aboutMeMessage = "About me has at most 1000 characters.";

    const empty = aboutMeErrors({ aboutMe: "" });
    const longest = aboutMeErrors({ aboutMe: "a".repeat(1000) });
    const tooLong = aboutMeErrors({ aboutMe: "a".repeat(1001) });

    expect(empty).toEqual({});
    expect(longest).toEqual({});
    expect(tooLong).toEqual({ aboutMe: aboutMeMessage });
  });
});

describe("change password form checks", () => {
  it("WFORM-8: the change password form checks each field", () => {
    const form = {
      currentPassword: "correct horse battery",
      newPassword: "tr0ub4dor & 3 more",
      confirmPassword: "tr0ub4dor & 3 more",
    };
    const keys = "🔑".repeat(15);

    const good = changePasswordErrors(form);
    const allBad = changePasswordErrors({
      currentPassword: "",
      newPassword: "p".repeat(14),
      confirmPassword: "something else entirely",
    });
    const mismatch = changePasswordErrors({
      ...form,
      confirmPassword: "tr0ub4dor & 3 mor",
    });
    const emoji = changePasswordErrors({
      ...form,
      newPassword: keys,
      confirmPassword: keys,
    });

    expect(good).toEqual({});
    expect(allBad).toEqual({
      currentPassword: "Enter your current password.",
      newPassword: passwordMessage,
      confirmPassword: "The new passwords do not match.",
    });
    expect(mismatch).toEqual({
      confirmPassword: "The new passwords do not match.",
    });
    expect(emoji).toEqual({});
  });
});

describe("change name form checks", () => {
  it("WFORM-10: the change name form checks the name", () => {
    const good = nameErrors({ name: "Ada King" });
    const spaces = nameErrors({ name: "   " });
    const longest = nameErrors({ name: "a".repeat(100) });
    const tooLong = nameErrors({ name: "a".repeat(101) });

    expect(good).toEqual({});
    expect(spaces).toEqual({ name: nameMessage });
    expect(longest).toEqual({});
    expect(tooLong).toEqual({ name: nameMessage });
  });
});

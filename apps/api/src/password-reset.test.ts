import { describe, it } from "vitest";

// specs/modules/password-reset.md
describe("password reset", () => {
  it.todo("PRESET-1: request emails one link to the user");
  it.todo(
    "PRESET-2: request sends nothing for an unknown email, and works for an unverified user",
  );
  it.todo("PRESET-3: confirm sets the new password and ends the old sessions");
  it.todo("PRESET-4: a link works once");
  it.todo("PRESET-5: a link expires after an hour");
  it.todo("PRESET-6: using one link makes the user's other links useless");
  it.todo("PRESET-7: a reset clears the email's login failures");
  it.todo("PRESET-8: the store never sees the token or the new password");
});

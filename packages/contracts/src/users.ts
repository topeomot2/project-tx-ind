import { z } from "zod";

/** An email address as callers send it. Compared without case by the api. */
export const EmailSchema = z.email().max(254);

/** Number of Unicode code points, so an emoji counts as one character. */
const codePoints = (text: string): number => Array.from(text).length;

/**
 * A password that follows the password rules: 15 to 128 characters,
 * counted as Unicode code points, any characters.
 */
export const PasswordSchema = z
  .string()
  .refine((text) => codePoints(text) >= 15 && codePoints(text) <= 128, {
    error: "A password has 15 to 128 characters.",
  });

/**
 * A user's display name (`NameSchema`): 1 to 100 characters after trimming
 * outer spaces; any characters but U+0000; not unique.
 *
 * An About Me (`AboutMeTextSchema`): plain text, outer spaces trimmed, then
 * at most 1000 characters, counted as Unicode code points; any characters
 * but U+0000. Empty means none.
 */

/** Postgres cannot store U+0000 in a text column. */
const holdsNoNull = (text: string): boolean =>
  !text.includes(String.fromCharCode(0));

export const NameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(holdsNoNull, {
    error: "A name cannot hold a null character.",
  });

export const AboutMeTextSchema = z
  .string()
  .trim()
  .refine((text) => codePoints(text) <= 1000, {
    error: "About me has at most 1000 characters.",
  })
  .refine(holdsNoNull, {
    error: "About me cannot hold a null character.",
  });

/** Body of POST /users. */
export const RegisterRequestSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
  aboutMe: AboutMeTextSchema.optional(),
});

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

/** A user as the api shows it. Never holds the password or its hash. */
export const UserSchema = z.strictObject({
  id: z.uuid(),
  name: NameSchema,
  email: EmailSchema,
});

export type User = z.infer<typeof UserSchema>;

/**
 * Body of POST /sessions. The password is only checked for presence, so a
 * password set under older rules can still log in.
 */
export const LogInRequestSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(512),
});

export type LogInRequest = z.infer<typeof LogInRequestSchema>;

/** Body of a successful POST /sessions. */
export const SessionSchema = z.strictObject({
  /** A signed JWT: send as `Authorization: Bearer <token>`. */
  token: z.jwt(),
  /** When the token stops working, as an ISO 8601 UTC time. */
  expiresAt: z.iso.datetime(),
});

export type Session = z.infer<typeof SessionSchema>;

/** Body of PUT /users/me/password. */
export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(512),
  newPassword: PasswordSchema,
});

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** Body of POST /email-verifications. The api decides if the token is real. */
export const VerifyEmailRequestSchema = z.object({
  token: z.string().min(1).max(512),
});

export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;

/** Body of POST /email-verifications/resend. */
export const ResendVerificationRequestSchema = z.object({
  email: EmailSchema,
});

export type ResendVerificationRequest = z.infer<
  typeof ResendVerificationRequestSchema
>;

/** Body of a GET or PUT /users/me/about answer: the user's own About Me. */
export const AboutMeSchema = z.strictObject({
  name: NameSchema,
  aboutMe: AboutMeTextSchema,
});

export type AboutMe = z.infer<typeof AboutMeSchema>;

/**
 * Body of PUT /users/me/about. Strict, so a name, email or password in it
 * makes it invalid: they cannot be changed this way.
 */
export const UpdateAboutMeRequestSchema = z.strictObject({
  aboutMe: AboutMeTextSchema,
});

export type UpdateAboutMeRequest = z.infer<typeof UpdateAboutMeRequestSchema>;

/**
 * Body of PUT /users/me/name. Strict, so an email, password or About Me in
 * it makes it invalid: they cannot be changed this way.
 */
export const UpdateNameRequestSchema = z.strictObject({ name: NameSchema });
export type UpdateNameRequest = z.infer<typeof UpdateNameRequestSchema>;

/** Body of POST /password-resets. */
export const RequestPasswordResetRequestSchema = z.strictObject({
  email: EmailSchema,
});

export type RequestPasswordResetRequest = z.infer<
  typeof RequestPasswordResetRequestSchema
>;

/** Body of POST /password-resets/confirm. The api decides if the token is real. */
export const ResetPasswordRequestSchema = z.strictObject({
  token: z.string().min(1).max(512),
  password: PasswordSchema,
});

export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

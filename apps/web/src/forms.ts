import {
  ChangePasswordRequestSchema,
  RegisterRequestSchema,
  UpdateAboutMeRequestSchema,
  UpdateNameRequestSchema,
} from "@repo/contracts";

/** A message for each register form field that is not valid. */
export interface RegisterErrors {
  name?: string;
  email?: string;
  password?: string;
  aboutMe?: string;
}

const messages = {
  name: "Enter a name of 1 to 100 characters.",
  email: "Enter a valid email address.",
  password: "A password has 15 to 128 characters.",
  aboutMe: "About me has at most 1000 characters.",
} as const;

/** Checks the register form. See specs/modules/web-forms.md. */
export function registerErrors(values: {
  name: string;
  email: string;
  password: string;
  aboutMe?: string;
}): RegisterErrors {
  const result = RegisterRequestSchema.safeParse(values);
  if (result.success) {
    return {};
  }
  const errors: RegisterErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (
      field === "name" ||
      field === "email" ||
      field === "password" ||
      field === "aboutMe"
    ) {
      errors[field] = messages[field];
    }
  }
  return errors;
}

/** Checks the About Me form. See specs/modules/web-forms.md. */
export function aboutMeErrors(values: { aboutMe: string }): {
  aboutMe?: string;
} {
  return UpdateAboutMeRequestSchema.safeParse(values).success
    ? {}
    : { aboutMe: messages.aboutMe };
}

/** A message for each change password form field that is not valid. */
export interface ChangePasswordErrors {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

const changePasswordMessages = {
  currentPassword: "Enter your current password.",
  newPassword: messages.password,
  confirmPassword: "The new passwords do not match.",
} as const;

/** Checks the change password form. See specs/modules/web-forms.md. */
export const changePasswordErrors: (values: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}) => ChangePasswordErrors = (values) => {
  const errors: ChangePasswordErrors = {};
  const result = ChangePasswordRequestSchema.safeParse(values);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const field = issue.path[0];
      if (field === "currentPassword" || field === "newPassword") {
        errors[field] = changePasswordMessages[field];
      }
    }
  }
  if (values.confirmPassword !== values.newPassword) {
    errors.confirmPassword = changePasswordMessages.confirmPassword;
  }
  return errors;
};

/** Checks the change name form. See specs/modules/web-forms.md. */
export const nameErrors: (values: { name: string }) => {
  name?: string;
} = (values) =>
  UpdateNameRequestSchema.safeParse(values).success
    ? {}
    : { name: messages.name };

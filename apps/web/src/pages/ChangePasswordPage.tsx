import { useEffect, useState, type SyntheticEvent } from "react";
import type { ApiClient } from "../client.ts";
import { changePasswordErrors, type ChangePasswordErrors } from "../forms.ts";
import { navigate } from "../navigation.ts";
import type { SessionStore } from "../session.ts";
import { somethingWentWrong } from "./messages.ts";

type Field = keyof ChangePasswordErrors;

const fields: { field: Field; label: string; autoComplete: string }[] = [
  {
    field: "currentPassword",
    label: "Current password",
    autoComplete: "current-password",
  },
  { field: "newPassword", label: "New password", autoComplete: "new-password" },
  {
    field: "confirmPassword",
    label: "Confirm new password",
    autoComplete: "new-password",
  },
];

/** Change the logged-in visitor's password (specs/product/web.md). */
export function ChangePasswordPage({
  client,
  session,
}: {
  client: ApiClient;
  session: SessionStore;
}) {
  const [values, setValues] = useState<Record<Field, string>>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState<ChangePasswordErrors>({});
  const [alert, setAlert] = useState<string | undefined>();
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.token() === undefined) {
      navigate("/login", { replace: true });
    }
  }, [session]);

  function toLogIn() {
    session.clear();
    navigate("/login", { replace: true });
  }

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setAlert(undefined);
    setChanged(false);
    const found = changePasswordErrors(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }
    const token = session.token();
    if (token === undefined) {
      toLogIn();
      return;
    }
    setBusy(true);
    try {
      const result = await client.changePassword(token, {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      if (result.ok) {
        // The api ended the old token (USER-9); keep the new one.
        session.save(result.value);
        setValues({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
        setChanged(true);
      } else if (result.code === "unauthenticated") {
        toLogIn();
      } else if (result.code === "invalid_credentials") {
        setAlert("The current password is wrong.");
      } else {
        setAlert("Check the fields and try again.");
      }
    } catch {
      setAlert(somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Change password</h1>
      <form onSubmit={(event) => void submit(event)} noValidate>
        {fields.map(({ field, label, autoComplete }) => {
          const error = errors[field];
          return (
            <div className="field" key={field}>
              <label htmlFor={field}>{label}</label>
              <input
                id={field}
                name={field}
                type="password"
                autoComplete={autoComplete}
                value={values[field]}
                aria-invalid={error !== undefined}
                aria-describedby={
                  error === undefined ? undefined : `${field}-error`
                }
                onChange={(event) => {
                  setValues({ ...values, [field]: event.target.value });
                }}
              />
              {error === undefined ? null : (
                <p className="error" id={`${field}-error`}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
        {alert === undefined ? null : <p role="alert">{alert}</p>}
        {changed ? <p role="status">Your password is changed.</p> : null}
        <button type="submit" disabled={busy}>
          Change password
        </button>
      </form>
    </section>
  );
}

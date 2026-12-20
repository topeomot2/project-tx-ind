import { useCallback, useState, type SyntheticEvent } from "react";
import type { ApiClient } from "../client.ts";
import { nameErrors } from "../forms.ts";
import { navigate } from "../navigation.ts";
import type { SessionStore } from "../session.ts";
import { somethingWentWrong } from "./messages.ts";
import { useSignedInData } from "./useSignedInData.ts";

/**
 * Change name: the visitor replaces their name, by the rules of
 * registering (specs/product/web.md, WEB-24 to WEB-27). Opened from "Edit
 * personal details"; not in the menu.
 */
export function ChangeNamePage({
  client,
  session,
}: {
  client: ApiClient;
  session: SessionStore;
}) {
  const load = useCallback((token: string) => client.me(token), [client]);
  const loaded = useSignedInData(session, load);

  if (loaded.state === "failed") {
    return <p role="alert">{somethingWentWrong}</p>;
  }
  if (loaded.state === "loading") {
    return <p>Loading…</p>;
  }
  return (
    <section>
      <h1>Change name</h1>
      <ChangeNameForm
        client={client}
        session={session}
        token={loaded.token}
        initial={loaded.value.name}
      />
    </section>
  );
}

function ChangeNameForm({
  client,
  session,
  token,
  initial,
}: {
  client: ApiClient;
  session: SessionStore;
  token: string;
  initial: string;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setAlert(undefined);
    const found = nameErrors({ name });
    setError(found.name);
    if (found.name !== undefined) {
      return;
    }
    setBusy(true);
    try {
      const result = await client.updateName(token, { name });
      if (result.ok) {
        navigate("/personal-details");
      } else if (result.code === "unauthenticated") {
        session.clear();
        navigate("/login", { replace: true });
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
    <form onSubmit={(event) => void submit(event)} noValidate>
      <div className="field">
        <label htmlFor="name">Name</label>
        <input
          id="name"
          name="name"
          autoComplete="name"
          value={name}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : "name-error"}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        {error === undefined ? null : (
          <p className="error" id="name-error">
            {error}
          </p>
        )}
      </div>
      {alert === undefined ? null : <p role="alert">{alert}</p>}
      <button type="submit" disabled={busy}>
        Save
      </button>
    </form>
  );
}

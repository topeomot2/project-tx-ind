import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
import type { ApiClient } from "../client.ts";
import { nameErrors } from "../forms.ts";
import { navigate } from "../navigation.ts";
import type { SessionStore } from "../session.ts";
import { somethingWentWrong } from "./messages.ts";
import { useSignedInData } from "./useSignedInData.ts";

/** Change the logged-in visitor's name (specs/product/web.md). */
export function ChangeNamePage({
  client,
  session,
}: {
  client: ApiClient;
  session: SessionStore;
}) {
  // Bumped when another session replaces the one the form was loaded
  // under, so the page loads again, from the start, under the new one.
  const [loads, setLoads] = useState(0);
  const reload = useCallback(() => {
    setLoads((count) => count + 1);
  }, []);
  return (
    <ChangeName
      key={loads}
      client={client}
      session={session}
      onReplaced={reload}
    />
  );
}

function ChangeName({
  client,
  session,
  onReplaced,
}: {
  client: ApiClient;
  session: SessionStore;
  onReplaced: () => void;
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
      <NameForm
        client={client}
        session={session}
        token={loaded.token}
        initial={loaded.value.name}
        onReplaced={onReplaced}
      />
    </section>
  );
}

function NameForm({
  client,
  session,
  token,
  initial,
  onReplaced,
}: {
  client: ApiClient;
  session: SessionStore;
  token: string;
  initial: string;
  /** Called when another session has replaced the form's one. */
  onReplaced: () => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // False once the form unmounts, so a late response is ignored.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setAlert(undefined);
    const found = nameErrors({ name });
    setError(found.name);
    if (found.name !== undefined) {
      return;
    }
    const toLogIn = () => {
      session.clear();
      navigate("/login", { replace: true });
    };
    // A session that expired or was cleared while the form was open sends
    // the visitor to log in, not a request the api would refuse.
    const current = session.token();
    if (current === undefined) {
      toLogIn();
      return;
    }
    // Another session (a log in from another tab, say) replaced the one
    // this form was loaded under, so the form's token is no longer valid.
    // Load the page again under the new session, so the visitor sees the
    // current name before saving.
    if (current !== token) {
      onReplaced();
      return;
    }
    setBusy(true);
    // A response counts only while this form is shown and no other
    // session has replaced the one that sent it. A session that has
    // since expired or been cleared still counts, so a refusal sends
    // the visitor to log in.
    const stale = () => {
      if (!mounted.current) {
        return true;
      }
      const current = session.token();
      return current !== undefined && current !== token;
    };
    try {
      const result = await client.updateName(token, { name });
      if (stale()) {
        if (mounted.current) {
          onReplaced();
        }
        return;
      }
      if (result.ok) {
        navigate("/personal-details");
      } else if (result.code === "unauthenticated") {
        toLogIn();
      } else {
        setAlert("Check the fields and try again.");
      }
    } catch {
      if (!stale()) {
        setAlert(somethingWentWrong);
      } else if (mounted.current) {
        onReplaced();
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <div className="field">
        <label htmlFor="name">Name</label>
        <input
          id="name"
          name="name"
          type="text"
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

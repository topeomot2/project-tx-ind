import { useCallback, useState, type SyntheticEvent } from "react";
import type { ApiClient } from "../client.ts";
import { aboutMeErrors } from "../forms.ts";
import { navigate } from "../navigation.ts";
import type { SessionStore } from "../session.ts";
import { somethingWentWrong } from "./messages.ts";
import { useSignedInData } from "./useSignedInData.ts";

/**
 * Edit personal details: the name and email are shown, not editable; only
 * the About Me can change here (specs/product/about-me.md). "Change name"
 * opens /change-name (specs/product/web.md).
 */
export function PersonalDetailsPage({
  client,
  session,
}: {
  client: ApiClient;
  session: SessionStore;
}) {
  const load = useCallback(
    async (token: string) => {
      const [me, about] = await Promise.all([
        client.me(token),
        client.aboutMe(token),
      ]);
      if (!me.ok || !about.ok) {
        return { ok: false, code: "unauthenticated" } as const;
      }
      return {
        ok: true,
        value: { email: me.value.email, ...about.value },
      } as const;
    },
    [client],
  );
  const loaded = useSignedInData(session, load);

  if (loaded.state === "failed") {
    return <p role="alert">{somethingWentWrong}</p>;
  }
  if (loaded.state === "loading") {
    return <p>Loading…</p>;
  }
  return (
    <section>
      <h1>Edit personal details</h1>
      <dl>
        <dt>Name</dt>
        <dd>{loaded.value.name}</dd>
        <dt>Email</dt>
        <dd>{loaded.value.email}</dd>
      </dl>
      <button
        type="button"
        onClick={() => {
          navigate("/change-name");
        }}
      >
        Change name
      </button>
      <AboutMeForm
        client={client}
        session={session}
        token={loaded.token}
        initial={loaded.value.aboutMe}
      />
    </section>
  );
}

function AboutMeForm({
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
  const [aboutMe, setAboutMe] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    setAlert(undefined);
    const found = aboutMeErrors({ aboutMe });
    setError(found.aboutMe);
    if (found.aboutMe !== undefined) {
      return;
    }
    setBusy(true);
    try {
      const result = await client.updateAboutMe(token, { aboutMe });
      if (result.ok) {
        navigate("/about-me");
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
        <label htmlFor="aboutMe">About me</label>
        <textarea
          id="aboutMe"
          name="aboutMe"
          rows={6}
          value={aboutMe}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : "aboutMe-error"}
          onChange={(event) => {
            setAboutMe(event.target.value);
          }}
        />
        {error === undefined ? null : (
          <p className="error" id="aboutMe-error">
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

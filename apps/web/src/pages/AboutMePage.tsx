import { useCallback } from "react";
import type { ApiClient } from "../client.ts";
import { navigate } from "../navigation.ts";
import type { SessionStore } from "../session.ts";
import { somethingWentWrong } from "./messages.ts";
import { useSignedInData } from "./useSignedInData.ts";

/** The logged-in visitor's name and About Me (specs/product/about-me.md). */
export function AboutMePage({
  client,
  session,
}: {
  client: ApiClient;
  session: SessionStore;
}) {
  const load = useCallback((token: string) => client.aboutMe(token), [client]);
  const loaded = useSignedInData(session, load);

  if (loaded.state === "failed") {
    return <p role="alert">{somethingWentWrong}</p>;
  }
  if (loaded.state === "loading") {
    return <p>Loading…</p>;
  }
  const { name, aboutMe } = loaded.value;
  return (
    <section>
      <h1>About me</h1>
      <p className="name">{name}</p>
      {aboutMe === "" ? (
        <p>You have not written anything about yourself yet.</p>
      ) : (
        <p className="about-me">{aboutMe}</p>
      )}
      <button
        type="button"
        onClick={() => {
          navigate("/personal-details");
        }}
      >
        Edit
      </button>
    </section>
  );
}

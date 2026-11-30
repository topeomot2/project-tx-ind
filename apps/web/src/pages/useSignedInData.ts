import { useEffect, useState } from "react";
import type { Result } from "../client.ts";
import { navigate } from "../navigation.ts";
import type { SessionStore } from "../session.ts";

/** What a page that needs a logged-in visitor has loaded so far. */
export type Loaded<T> =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "ready"; token: string; value: T };

/**
 * Loads data for a page that needs a logged-in visitor. Without a session,
 * or when the api no longer accepts it, the visitor is sent to /login.
 */
export function useSignedInData<T>(
  session: SessionStore,
  load: (token: string) => Promise<Result<T, "unauthenticated">>,
): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ state: "loading" });

  useEffect(() => {
    const token = session.token();
    if (token === undefined) {
      navigate("/login", { replace: true });
      return;
    }
    let current = true;
    load(token).then(
      (result) => {
        if (!current) {
          return;
        }
        if (result.ok) {
          setLoaded({ state: "ready", token, value: result.value });
        } else {
          session.clear();
          navigate("/login", { replace: true });
        }
      },
      () => {
        if (current) {
          setLoaded({ state: "failed" });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [session, load]);

  return loaded;
}

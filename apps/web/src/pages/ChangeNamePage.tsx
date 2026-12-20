import type { JSX } from "react";
import type { ApiClient } from "../client.ts";
import type { SessionStore } from "../session.ts";

/**
 * Change name: the visitor replaces their name, by the rules of
 * registering (specs/product/web.md, WEB-24 to WEB-27). Opened from "Edit
 * personal details"; not in the menu.
 */
export const ChangeNamePage: (props: {
  client: ApiClient;
  session: SessionStore;
}) => JSX.Element = () => {
  throw new Error("NotImplemented");
};

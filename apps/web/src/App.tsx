import { useEffect } from "react";
import type { ApiClient } from "./client.ts";
import { Menu } from "./Menu.tsx";
import { usePath } from "./navigation.ts";
import { AboutMePage } from "./pages/AboutMePage.tsx";
import { ChangePasswordPage } from "./pages/ChangePasswordPage.tsx";
import { LogInPage } from "./pages/LogInPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { PersonalDetailsPage } from "./pages/PersonalDetailsPage.tsx";
import { RegisterPage } from "./pages/RegisterPage.tsx";
import { VerifyEmailPage } from "./pages/VerifyEmailPage.tsx";
import { WelcomePage } from "./pages/WelcomePage.tsx";
import type { SessionStore } from "./session.ts";
import type { ThemeChoice } from "./theme.ts";
import { ThemeSelect } from "./ThemeSelect.tsx";
import { pageTitle } from "./title.ts";

export interface AppProps {
  client: ApiClient;
  session: SessionStore;
  /** The theme choice when the app starts. */
  themeChoice: ThemeChoice;
  onThemeChoice: (choice: ThemeChoice) => void;
}

/** The pages of specs/product/web.md and about-me.md, by path. */
export function App({ client, session, themeChoice, onThemeChoice }: AppProps) {
  const path = usePath();
  useEffect(() => {
    document.title = pageTitle(path);
  }, [path]);
  return (
    <>
      <header>
        <Menu path={path} loggedIn={session.token() !== undefined} />
        <ThemeSelect initial={themeChoice} onChoose={onThemeChoice} />
      </header>
      <main>
        {path === "/register" ? (
          <RegisterPage client={client} />
        ) : path === "/verify-email" ? (
          <VerifyEmailPage client={client} />
        ) : path === "/login" ? (
          <LogInPage client={client} session={session} />
        ) : path === "/about-me" ? (
          <AboutMePage client={client} session={session} />
        ) : path === "/personal-details" ? (
          <PersonalDetailsPage client={client} session={session} />
        ) : path === "/change-password" ? (
          <ChangePasswordPage client={client} session={session} />
        ) : path === "/" ? (
          <WelcomePage client={client} session={session} />
        ) : (
          <NotFoundPage path={path} />
        )}
      </main>
    </>
  );
}

import { navigate } from "./navigation.ts";

type MenuLink = readonly [name: string, path: string];

const loggedOutLinks: readonly MenuLink[] = [
  ["Log in", "/login"],
  ["Create an account", "/register"],
];

const loggedInLinks: readonly MenuLink[] = [
  ["Home", "/"],
  ["About me", "/about-me"],
  ["Edit personal details", "/personal-details"],
  ["Change password", "/change-password"],
];

/**
 * The menu of specs/product/navigation.md: the pages the visitor can use,
 * with the page being shown marked current. Each link moves without
 * reloading the app.
 */
export function Menu({ path, loggedIn }: { path: string; loggedIn: boolean }) {
  const links = loggedIn ? loggedInLinks : loggedOutLinks;
  return (
    <nav aria-label="Main" className="menu">
      <ul>
        {links.map(([name, href]) => (
          <li key={href}>
            <a
              href={href}
              aria-current={href === path ? "page" : undefined}
              onClick={(event) => {
                event.preventDefault();
                navigate(href);
              }}
            >
              {name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

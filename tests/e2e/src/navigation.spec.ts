import { test } from "@playwright/test";
import { expect, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { newestToken } from "./mail.ts";

// specs/product/navigation.md: a menu of pages in the web app. NAV-1 is the
// tracer bullet: make it work first.

test.use({ baseURL: process.env["E2E_WEB_URL"] ?? "http://localhost:5173" });
const apiURL = process.env["E2E_API_URL"] ?? "http://localhost:3000";

const name = "Ada Lovelace";
const password = "correct horse battery";

/** A fresh email for each test, so tests never share an account. */
const freshEmail = () => `ada-${randomUUID()}@example.com`;

/** Registers and verifies Ada's account through the api. */
async function createAda(page: Page) {
  const email = freshEmail();
  const response = await page.request.post(`${apiURL}/users`, {
    data: { name, email, password },
  });
  expect(response.status()).toBe(201);
  const token = await newestToken(page.request, email);
  const verified = await page.request.post(`${apiURL}/email-verifications`, {
    data: { token },
  });
  expect(verified.status()).toBe(204);
  return email;
}

/** Fills and sends the log in form; the visitor must be on /login. */
async function sendLogIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(
    page.getByRole("heading", { name: `Welcome, ${name}`, exact: true }),
  ).toBeVisible();
}

/** Logs Ada in through the web app; ends on the welcome page at `/`. */
async function logInAda(page: Page, email: string) {
  await page.goto("/login");
  await sendLogIn(page, email);
}

/** The menu: the navigation landmark "Main" inside the page's banner. */
const menu = (page: Page) =>
  page.getByRole("banner").getByRole("navigation", { name: "Main" });

const heading = (page: Page, text: string) =>
  page.getByRole("heading", { name: text, exact: true });

type MenuLink = readonly [name: string, path: string];

const loggedOutMenu: MenuLink[] = [
  ["Log in", "/login"],
  ["Create an account", "/register"],
];

const loggedInMenu: MenuLink[] = [
  ["Home", "/"],
  ["About me", "/about-me"],
  ["Edit personal details", "/personal-details"],
  ["Change password", "/change-password"],
];

/** The path a link opens, whether its href is relative or absolute. */
async function pathOf(link: Locator) {
  return link.evaluate((element) =>
    element instanceof HTMLAnchorElement ? new URL(element.href).pathname : "",
  );
}

/**
 * The menu holds exactly these links, in this order, and only `current`
 * (or none, when it is undefined) has aria-current="page".
 */
async function expectMenu(
  page: Page,
  links: MenuLink[],
  current: string | undefined,
) {
  const items = menu(page).getByRole("link");
  await expect(items).toHaveCount(links.length);
  for (const [index, [linkName, path]] of links.entries()) {
    const item = items.nth(index);
    await expect(item).toHaveAccessibleName(linkName);
    expect(await pathOf(item)).toBe(path);
  }
  const currentLinks = menu(page).locator('[aria-current="page"]');
  if (current === undefined) {
    await expect(currentLinks).toHaveCount(0);
  } else {
    await expect(currentLinks).toHaveCount(1);
    await expect(
      menu(page).getByRole("link", { name: current, exact: true }),
    ).toHaveAttribute("aria-current", "page");
  }
}

/** Checks NAV-5 on the page now shown, whose menu holds `links`. */
async function expectOneMenu(
  page: Page,
  links: MenuLink[],
  current: string | undefined,
) {
  await expect(page.getByRole("navigation")).toHaveCount(1);
  await expect(menu(page)).toHaveCount(1);
  await expectMenu(page, links, current);
  const theme = page.getByRole("combobox", { name: "Theme", exact: true });
  await expect(theme).toHaveCount(1);
  // `or` matches in document order: the menu, then the select "Theme".
  const inOrder = await menu(page)
    .or(theme)
    .evaluateAll((elements) =>
      elements.map((element) => element.tagName.toLowerCase()),
    );
  expect(inOrder).toEqual(["nav", "select"]);
  for (const [linkName] of links) {
    await expect(
      page.getByRole("link", { name: linkName, exact: true }),
    ).toHaveCount(1);
  }
}

test("NAV-1: a visitor who has not logged in sees the log in and register pages", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(heading(page, "Log in")).toBeVisible();
  await expectMenu(page, loggedOutMenu, "Log in");

  await menu(page)
    .getByRole("link", { name: "Create an account", exact: true })
    .click();

  await expect(page).toHaveURL(/\/register$/);
  await expect(heading(page, "Create an account")).toBeVisible();
  await expectMenu(page, loggedOutMenu, "Create an account");
});

test("NAV-2: a logged-in visitor sees the pages for their account", async ({
  page,
}) => {
  const email = await createAda(page);
  await logInAda(page, email);
  await expect(page).toHaveURL(/\/$/);

  await expectMenu(page, loggedInMenu, "Home");

  await expect(
    page.getByRole("link", { name: "Log in", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Create an account", exact: true }),
  ).toHaveCount(0);
});

test("NAV-3: each link opens its page and marks it current", async ({
  page,
}) => {
  const email = await createAda(page);
  await logInAda(page, email);
  const presses = [
    ["About me", /\/about-me$/, "About me"],
    ["Edit personal details", /\/personal-details$/, "Edit personal details"],
    ["Change password", /\/change-password$/, "Change password"],
    ["Home", /\/$/, `Welcome, ${name}`],
  ] as const;

  for (const [linkName, url, pageHeading] of presses) {
    await menu(page).getByRole("link", { name: linkName, exact: true }).click();

    await expect(page).toHaveURL(url);
    await expect(heading(page, pageHeading)).toBeVisible();
    await expectMenu(page, loggedInMenu, linkName);
  }
});

test("NAV-4: the menu follows logging in and out", async ({ page }) => {
  const email = await createAda(page);
  await page.goto("/login");
  await expect(heading(page, "Log in")).toBeVisible();
  let loads = 0;
  page.on("load", () => {
    loads += 1;
  });

  await sendLogIn(page, email);

  await expectMenu(page, loggedInMenu, "Home");
  expect(loads).toBe(0);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(heading(page, "Log in")).toBeVisible();
  await expectMenu(page, loggedOutMenu, "Log in");
});

test("NAV-5: every page has the one menu, and each of its links once", async ({
  page,
}) => {
  const loggedOutPages = [
    ["/register", "Create an account", "Create an account"],
    ["/login", "Log in", "Log in"],
    ["/verify-email?token=nope", "Verify your email", undefined],
  ] as const;
  const loggedInPages = [
    ["/", `Welcome, ${name}`, "Home"],
    ["/about-me", "About me", "About me"],
    ["/personal-details", "Edit personal details", "Edit personal details"],
    ["/change-password", "Change password", "Change password"],
  ] as const;

  for (const [path, pageHeading, current] of loggedOutPages) {
    await page.goto(path);
    await expect(heading(page, pageHeading)).toBeVisible();

    await expectOneMenu(page, loggedOutMenu, current);
  }

  const email = await createAda(page);
  await logInAda(page, email);
  for (const [path, pageHeading, current] of loggedInPages) {
    await page.goto(path);
    await expect(heading(page, pageHeading)).toBeVisible();

    await expectOneMenu(page, loggedInMenu, current);
  }
});

test("NAV-6: the menu works with the keyboard", async ({ page }) => {
  await page.goto("/login");
  await expect(heading(page, "Log in")).toBeVisible();
  const logIn = menu(page).getByRole("link", { name: "Log in", exact: true });
  const register = menu(page).getByRole("link", {
    name: "Create an account",
    exact: true,
  });

  await page.keyboard.press("Tab");
  await expect(logIn).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(register).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/register$/);
  await expect(heading(page, "Create an account")).toBeVisible();
});

import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { emailsTo, linksIn, newestToken, waitForEmails } from "./mail.ts";

// specs/product/web.md: the web app, through the browser. Accounts are set
// up through the api directly, on its own origin (web-access.md).
test.use({ baseURL: process.env["E2E_WEB_URL"] ?? "http://localhost:5173" });
const apiURL = process.env["E2E_API_URL"] ?? "http://localhost:3000";

const name = "Ada Lovelace";
const password = "correct horse battery";

/** A fresh email for each test, so tests never share an account. */
const freshEmail = () => `ada-${randomUUID()}@example.com`;

/** Registers an account through the api, without verifying it. */
async function registerOnly(page: Page, email: string) {
  const response = await page.request.post(`${apiURL}/users`, {
    data: { name, email, password },
  });
  expect(response.status()).toBe(201);
}

/** Registers and verifies an account through the api. */
async function createAccount(page: Page, email: string) {
  await registerOnly(page, email);
  const token = await newestToken(page.request, email);
  const verified = await page.request.post(`${apiURL}/email-verifications`, {
    data: { token },
  });
  expect(verified.status()).toBe(204);
}

async function fillLogIn(page: Page, email: string, withPassword = password) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(withPassword);
  await page.getByRole("button", { name: "Log in" }).click();
}

const welcome = (page: Page) =>
  page.getByRole("heading", { name: `Welcome, ${name}` });

test("WEB-1: a visitor can register and is asked to check their email", async ({
  page,
}) => {
  const email = freshEmail();
  await page.goto("/register");

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  await expect(
    page.getByText(`We sent a link to ${email}. Open it to verify your email.`),
  ).toBeVisible();
  expect(await waitForEmails(page.request, email)).toHaveLength(1);
});

test("WEB-2: registering a taken email says so", async ({ page }) => {
  const email = freshEmail();
  await createAccount(page, email);
  await page.goto("/register");

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email.toUpperCase());
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "An account with this email already exists.",
  );
  await expect(page).toHaveURL(/\/register$/);
});

test("WEB-3: the register form checks the fields before sending", async ({
  page,
}) => {
  await page.goto("/register");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(apiURL)) {
      sent.push(request.url());
    }
  });

  await page.getByLabel("Name").fill("  ");
  await page.getByLabel("Email").fill("ada");
  await page.getByLabel("Password").fill("p".repeat(14));
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByText("Enter a name of 1 to 100 characters."),
  ).toBeVisible();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(
    page.getByText("A password has 15 to 128 characters."),
  ).toBeVisible();
  // Each message is tied to its own field, not just shown on the page.
  await expect(page.getByLabel("Name")).toHaveAccessibleDescription(
    "Enter a name of 1 to 100 characters.",
  );
  await expect(page.getByLabel("Email")).toHaveAccessibleDescription(
    "Enter a valid email address.",
  );
  await expect(page.getByLabel("Password")).toHaveAccessibleDescription(
    "A password has 15 to 128 characters.",
  );
  await expect(page).toHaveURL(/\/register$/);
  expect(sent).toEqual([]);
});

test("WEB-4: a registered visitor can log in", async ({ page }) => {
  const email = freshEmail();
  await createAccount(page, email);

  await fillLogIn(page, email);

  await expect(welcome(page)).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("WEB-5: wrong credentials do not say which part was wrong", async ({
  page,
}) => {
  const email = freshEmail();
  await createAccount(page, email);

  await fillLogIn(page, email, "not the password");
  const first = await page.getByRole("alert").textContent();
  await fillLogIn(page, freshEmail());

  expect(first).toBe("The email or password is wrong.");
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is wrong.",
  );
  await expect(page).toHaveURL(/\/login$/);
});

test("WEB-6: a logged-in visitor stays logged in after a reload", async ({
  page,
}) => {
  const email = freshEmail();
  await createAccount(page, email);
  await fillLogIn(page, email);
  await expect(welcome(page)).toBeVisible();

  await page.reload();

  await expect(welcome(page)).toBeVisible();
});

test("WEB-7: a visitor can log out", async ({ page }) => {
  const email = freshEmail();
  await createAccount(page, email);
  await fillLogIn(page, email);
  await expect(welcome(page)).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(welcome(page)).toBeHidden();
});

test("WEB-8: the welcome page needs a logged-in visitor", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
});

test("WEB-9: logging out in one browser logs out the others", async ({
  browser,
}) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const email = freshEmail();
  await createAccount(a, email);
  await fillLogIn(a, email);
  await fillLogIn(b, email);
  await expect(welcome(a)).toBeVisible();
  await expect(welcome(b)).toBeVisible();

  await a.getByRole("button", { name: "Log out" }).click();
  await expect(a).toHaveURL(/\/login$/);
  await b.reload();

  await expect(b).toHaveURL(/\/login$/);
  await expect(b.getByRole("heading", { name: "Log in" })).toBeVisible();
});

test("WEB-10: a failing api shows a general error", async ({ page }) => {
  await page.route(`${apiURL}/sessions`, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        code: "internal_error",
        message: "Something went wrong.",
      }),
    }),
  );

  await fillLogIn(page, freshEmail());

  await expect(page.getByRole("alert")).toHaveText(
    "Something went wrong. Try again.",
  );
  await expect(page).toHaveURL(/\/login$/);
});

test("WEB-11: opening the link verifies the email", async ({ page }) => {
  const email = freshEmail();
  await registerOnly(page, email);
  const [emailed] = await waitForEmails(page.request, email);
  const link = emailed === undefined ? undefined : linksIn(emailed)[0];

  await page.goto(link?.toString() ?? "/verify-email");

  await expect(
    page.getByRole("heading", { name: "Your email is verified" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Log in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(welcome(page)).toBeVisible();
});

test("WEB-12: a used or broken link says so", async ({ page }) => {
  const email = freshEmail();
  await createAccount(page, email);
  const used = await newestToken(page.request, email);
  const message = "This link is not valid. Ask for a new one by logging in.";

  await page.goto(`/verify-email?token=${encodeURIComponent(used)}`);
  await expect(page.getByRole("alert")).toHaveText(message);
  await page.goto("/verify-email?token=nope");

  await expect(page.getByRole("alert")).toHaveText(message);
});

test("WEB-13: logging in before verifying offers a new link", async ({
  page,
}) => {
  const email = freshEmail();
  await registerOnly(page, email);
  await waitForEmails(page.request, email);

  await fillLogIn(page, email);
  await expect(page.getByRole("alert")).toHaveText(
    "Verify your email first. We sent you a link.",
  );
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("button", { name: "Send the link again" }).click();

  await expect(page.getByText("We sent a new link.")).toBeVisible();
  await expect
    .poll(async () => (await emailsTo(page.request, email)).length)
    .toBe(2);
});

// Change password (issue #35). WEB-14 is the tracer bullet: make it work
// first.
const newPassword = "tr0ub4dor & 3 more";

/** Fills the change password form on the page it is on, and sends it. */
async function fillChangePassword(
  page: Page,
  current: string,
  next: string,
  confirm: string,
) {
  await page.getByLabel("Current password", { exact: true }).fill(current);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm new password", { exact: true }).fill(confirm);
  await page.getByRole("button", { name: "Change password" }).click();
}

/** Creates Ada's account and logs in; ends on the welcome page. */
async function loggedInAda(page: Page) {
  const email = freshEmail();
  await createAccount(page, email);
  await fillLogIn(page, email);
  await expect(welcome(page)).toBeVisible();
  return email;
}

/** The status of logging in through the api with this password. */
async function logInStatus(page: Page, email: string, withPassword: string) {
  const response = await page.request.post(`${apiURL}/sessions`, {
    data: { email, password: withPassword },
  });
  return response.status();
}

test("WEB-14: a logged-in visitor can change their password", async ({
  page,
}) => {
  const email = await loggedInAda(page);

  await page.getByRole("link", { name: "Change password" }).click();
  await expect(page).toHaveURL(/\/change-password$/);
  await expect(
    page.getByRole("heading", { name: "Change password" }),
  ).toBeVisible();
  for (const label of [
    "Current password",
    "New password",
    "Confirm new password",
  ]) {
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute(
      "type",
      "password",
    );
  }
  await fillChangePassword(page, password, newPassword, newPassword);

  await expect(page.getByRole("status")).toHaveText(
    "Your password is changed.",
  );
  await page.goto("/");
  await expect(welcome(page)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await fillLogIn(page, email, newPassword);
  await expect(welcome(page)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await fillLogIn(page, email, password);
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is wrong.",
  );
});

test("WEB-15: a wrong current password says so", async ({ page }) => {
  const email = await loggedInAda(page);
  await page.goto("/change-password");

  await fillChangePassword(page, "not the password", newPassword, newPassword);

  await expect(page.getByRole("alert")).toHaveText(
    "The current password is wrong.",
  );
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto("/");
  await expect(welcome(page)).toBeVisible();
  expect(await logInStatus(page, email, password)).toBe(200);
});

test("WEB-16: the change password form checks the fields before sending", async ({
  page,
}) => {
  const email = await loggedInAda(page);
  await page.goto("/change-password");
  await expect(
    page.getByRole("heading", { name: "Change password" }),
  ).toBeVisible();
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(`${apiURL}/users/me/password`)) {
      sent.push(request.url());
    }
  });

  await fillChangePassword(page, "", "p".repeat(14), "something else entirely");

  await expect(page.getByText("Enter your current password.")).toBeVisible();
  await expect(
    page.getByText("A password has 15 to 128 characters."),
  ).toBeVisible();
  await expect(page.getByText("The new passwords do not match.")).toBeVisible();
  // Each message is tied to its own field, not just shown on the page.
  await expect(page.getByLabel("Current password")).toHaveAccessibleDescription(
    "Enter your current password.",
  );
  await expect(
    page.getByLabel("New password", { exact: true }),
  ).toHaveAccessibleDescription("A password has 15 to 128 characters.");
  await expect(
    page.getByLabel("Confirm new password"),
  ).toHaveAccessibleDescription("The new passwords do not match.");
  await expect(page).toHaveURL(/\/change-password$/);
  expect(sent).toEqual([]);
  expect(await logInStatus(page, email, password)).toBe(200);
});

test("WEB-17: changing the password logs out the other browsers", async ({
  browser,
}) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const email = await loggedInAda(a);
  await fillLogIn(b, email);
  await expect(welcome(b)).toBeVisible();

  await a.goto("/change-password");
  await fillChangePassword(a, password, newPassword, newPassword);
  await expect(a.getByRole("status")).toHaveText("Your password is changed.");
  await b.reload();
  await a.goto("/");

  await expect(b).toHaveURL(/\/login$/);
  await expect(b.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(welcome(a)).toBeVisible();
});

test("WEB-18: the change password page needs a logged-in visitor", async ({
  page,
}) => {
  await page.goto("/change-password");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
});

test("WEB-19: a session ended elsewhere sends the visitor to log in", async ({
  browser,
}) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const email = await loggedInAda(a);
  await fillLogIn(b, email);
  await expect(welcome(b)).toBeVisible();
  await b.goto("/change-password");
  await expect(
    b.getByRole("heading", { name: "Change password" }),
  ).toBeVisible();

  await a.getByRole("button", { name: "Log out" }).click();
  await expect(a).toHaveURL(/\/login$/);
  await fillChangePassword(b, password, newPassword, newPassword);

  await expect(b).toHaveURL(/\/login$/);
  await expect(b.getByRole("heading", { name: "Log in" })).toBeVisible();
  expect(await logInStatus(b, email, password)).toBe(200);
});

test("WEB-20: a failing api shows a general error on the change password page", async ({
  page,
}) => {
  await loggedInAda(page);
  await page.route(`${apiURL}/users/me/password`, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        code: "internal_error",
        message: "Something went wrong.",
      }),
    }),
  );
  await page.goto("/change-password");

  await fillChangePassword(page, password, newPassword, newPassword);

  await expect(page.getByRole("alert")).toHaveText(
    "Something went wrong. Try again.",
  );
  await expect(page).toHaveURL(/\/change-password$/);
});

// Page not found (issue #54). The menu is the one of NAV-1 or NAV-2
// (specs/product/navigation.md).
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

/** Opens /no-such-page and checks WEB-21 there, with this menu. */
async function expectPageNotFound(page: Page, links: MenuLink[]) {
  await page.goto("/no-such-page");

  await expect(page).toHaveURL(/\/no-such-page$/);
  await expect(
    page.getByRole("heading", { name: "Page not found", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("There is no page at /no-such-page.", { exact: true }),
  ).toBeVisible();
  const menu = page
    .getByRole("banner")
    .getByRole("navigation", { name: "Main" });
  const items = menu.getByRole("link");
  await expect(items).toHaveCount(links.length);
  for (const [index, [linkName, path]] of links.entries()) {
    const item = items.nth(index);
    await expect(item).toHaveAccessibleName(linkName);
    const opens = await item.evaluate((element) =>
      element instanceof HTMLAnchorElement
        ? new URL(element.href).pathname
        : "",
    );
    expect(opens).toBe(path);
  }
  await expect(menu.locator('[aria-current="page"]')).toHaveCount(0);
}

test("WEB-21: an address the web app does not know says so", async ({
  browser,
}) => {
  const visitor = await (await browser.newContext()).newPage();
  const ada = await (await browser.newContext()).newPage();
  await loggedInAda(ada);

  await expectPageNotFound(visitor, loggedOutMenu);
  await expectPageNotFound(ada, loggedInMenu);
});

// Page name in the browser tab (issue #85). Titles are the table of WEB-22.
type PageTitle = readonly [path: string, title: string];

const visitorTitles: readonly PageTitle[] = [
  ["/login", "Log in · Project TX"],
  ["/register", "Create an account · Project TX"],
  ["/verify-email?token=nope", "Verify your email · Project TX"],
  ["/no-such-page", "Page not found · Project TX"],
];

const adaTitles: readonly PageTitle[] = [
  ["/", "Home · Project TX"],
  ["/about-me", "About me · Project TX"],
  ["/personal-details", "Edit personal details · Project TX"],
  ["/change-password", "Change password · Project TX"],
];

test("WEB-22: the browser tab names the page", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  const ada = await (await browser.newContext()).newPage();
  await loggedInAda(ada);

  for (const [path, title] of visitorTitles) {
    await visitor.goto(path);
    await expect(visitor).toHaveTitle(title);
  }
  for (const [path, title] of adaTitles) {
    await ada.goto(path);
    await expect(ada).toHaveTitle(title);
  }
});

test("WEB-22: a working verification link keeps the page's title", async ({
  page,
}) => {
  const email = freshEmail();
  await registerOnly(page, email);
  const [emailed] = await waitForEmails(page.request, email);
  const link = emailed === undefined ? undefined : linksIn(emailed)[0];

  await page.goto(link?.toString() ?? "/verify-email");

  // The heading changes once the link has worked; the title must not.
  await expect(
    page.getByRole("heading", { name: "Your email is verified" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Verify your email · Project TX");
});

test("WEB-23: the browser tab title follows the visitor", async ({ page }) => {
  await loggedInAda(page);
  // A mark on the window: a reload of the page would clear it.
  await page.evaluate(() => {
    Object.assign(window, { webTwentyThree: true });
  });
  const menu = page
    .getByRole("banner")
    .getByRole("navigation", { name: "Main" });

  await menu.getByRole("link", { name: "About me" }).click();
  await expect(page).toHaveTitle("About me · Project TX");
  await page.goBack();
  await expect(page).toHaveTitle("Home · Project TX");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveTitle("Log in · Project TX");

  expect(await page.evaluate(() => "webTwentyThree" in window)).toBe(true);
});

// Changing the name (issue #86).
const nameMessage = "Enter a name of 1 to 100 characters.";

/** The "Name" text box of the change name page. */
const nameBox = (page: Page) =>
  page.getByRole("textbox", { name: "Name", exact: true });

/** Opens /change-name and waits until the box holds the current name. */
async function openChangeName(page: Page) {
  await page.goto("/change-name");
  await expect(
    page.getByRole("heading", { name: "Change name" }),
  ).toBeVisible();
  await expect(nameBox(page)).toHaveValue(name);
}

/** Replaces the name on the change name page and presses "Save". */
async function saveName(page: Page, newName: string) {
  await nameBox(page).fill(newName);
  await page.getByRole("button", { name: "Save" }).click();
}

test("WEB-24: a logged-in visitor can change their name", async ({ page }) => {
  await loggedInAda(page);
  await page.goto("/personal-details");
  await expect(
    page.getByRole("heading", { name: "Edit personal details" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Change name" }).click();
  await expect(page).toHaveURL(/\/change-name$/);
  await expect(
    page.getByRole("heading", { name: "Change name" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Change name · Project TX");
  await expect(nameBox(page)).toHaveValue(name);
  await saveName(page, "Ada King");

  await expect(page).toHaveURL(/\/personal-details$/);
  await expect(
    page.getByRole("heading", { name: "Edit personal details" }),
  ).toBeVisible();
  await expect(page.getByText("Ada King")).toBeVisible();
  await page.goto("/about-me");
  await expect(page.getByRole("heading", { name: "About me" })).toBeVisible();
  await expect(page.getByText("Ada King")).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Welcome, Ada King" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Welcome, Ada King" }),
  ).toBeVisible();
});

test("WEB-25: the change name form checks the name before sending", async ({
  page,
}) => {
  await loggedInAda(page);
  await openChangeName(page);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(`${apiURL}/users/me/name`)) {
      sent.push(request.url());
    }
  });

  for (const bad of ["   ", "a".repeat(101)]) {
    await saveName(page, bad);

    await expect(page.getByText(nameMessage)).toBeVisible();
    // The message is tied to the Name field, not just shown on the page.
    await expect(nameBox(page)).toHaveAccessibleDescription(nameMessage);
    await expect(page).toHaveURL(/\/change-name$/);
  }
  expect(sent).toEqual([]);
  await page.goto("/personal-details");
  await expect(
    page.getByRole("heading", { name: "Edit personal details" }),
  ).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
});

test("WEB-26: the change name page needs a session that still works", async ({
  browser,
}) => {
  const visitor = await (await browser.newContext()).newPage();
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const email = await loggedInAda(a);
  await fillLogIn(b, email);
  await expect(welcome(b)).toBeVisible();
  await openChangeName(b);

  await visitor.goto("/change-name");
  await a.getByRole("button", { name: "Log out" }).click();
  await expect(a).toHaveURL(/\/login$/);
  await saveName(b, "Ada King");

  await expect(visitor).toHaveURL(/\/login$/);
  await expect(visitor.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(b).toHaveURL(/\/login$/);
  await expect(b.getByRole("heading", { name: "Log in" })).toBeVisible();
  await fillLogIn(b, email);
  await expect(welcome(b)).toBeVisible();
});

test("WEB-27: a failing api shows a general error on the change name page", async ({
  page,
}) => {
  await loggedInAda(page);
  await page.route(`${apiURL}/users/me/name`, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({
        code: "internal_error",
        message: "Something went wrong.",
      }),
    }),
  );
  await openChangeName(page);

  await saveName(page, "Ada King");

  await expect(page.getByRole("alert")).toHaveText(
    "Something went wrong. Try again.",
  );
  await expect(page).toHaveURL(/\/change-name$/);
});

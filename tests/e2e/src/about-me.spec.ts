import { test } from "@playwright/test";

// specs/product/about-me.md: the About Me through the api, then through
// the web app. ABOUT-7 is the tracer bullet: make it work first.

import {
  AboutMeSchema,
  ApiErrorSchema,
  SessionSchema,
  UserSchema,
} from "@repo/contracts";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { newestToken, waitForEmails, linksIn } from "./mail.ts";

const apiURL = process.env["E2E_API_URL"] ?? "http://localhost:3000";
const webURL = process.env["E2E_WEB_URL"] ?? "http://localhost:5173";

const name = "Ada Lovelace";
const password = "correct horse battery";

/** A fresh email for each test, so tests never share an account. */
const freshEmail = () => `ada-${randomUUID()}@example.com`;

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** Registers through the api, and verifies the email if that worked. */
async function register(
  request: APIRequestContext,
  email: string,
  aboutMe?: string,
) {
  const response = await request.post(`${apiURL}/users`, {
    data:
      aboutMe === undefined
        ? { name, email, password }
        : { name, email, password, aboutMe },
  });
  if (response.status() === 201) {
    const token = await newestToken(request, email);
    const verified = await request.post(`${apiURL}/email-verifications`, {
      data: { token },
    });
    expect(verified.status()).toBe(204);
  }
  return response;
}

async function logIn(request: APIRequestContext, email: string) {
  return request.post(`${apiURL}/sessions`, { data: { email, password } });
}

/** Registers, verifies and logs in through the api; returns the token. */
async function tokenFor(
  request: APIRequestContext,
  email: string,
  aboutMe?: string,
) {
  expect((await register(request, email, aboutMe)).status()).toBe(201);
  const response = await logIn(request, email);
  expect(response.status()).toBe(200);
  return SessionSchema.parse(await response.json()).token;
}

async function readAboutMe(request: APIRequestContext, token: string) {
  const response = await request.get(`${apiURL}/users/me/about`, {
    headers: bearer(token),
  });
  expect(response.status()).toBe(200);
  return AboutMeSchema.parse(await response.json());
}

async function putAboutMe(
  request: APIRequestContext,
  token: string,
  data: unknown,
) {
  return request.put(`${apiURL}/users/me/about`, {
    data,
    headers: bearer(token),
  });
}

async function expectApiError(
  response: Awaited<ReturnType<APIRequestContext["get"]>>,
  status: number,
  code: string,
) {
  expect(response.status()).toBe(status);
  expect(ApiErrorSchema.parse(await response.json()).code).toBe(code);
}

/** Logs in through the web app's form and waits for the welcome page. */
async function webLogIn(page: Page, email: string) {
  await page.goto(`${webURL}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(
    page.getByRole("heading", { name: `Welcome, ${name}` }),
  ).toBeVisible();
}

/** Opens the About me page and waits for it to show the user. */
async function openAboutMe(page: Page) {
  await page.goto(`${webURL}/about-me`);
  await expect(page.getByRole("heading", { name: "About me" })).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
}

test("ABOUT-1: registering with an About Me keeps it", async ({ request }) => {
  const email = freshEmail();

  const registered = await register(
    request,
    email,
    "  I write notes on the Analytical Engine.  ",
  );
  const response = await logIn(request, email);
  const token = SessionSchema.parse(await response.json()).token;
  const aboutMe = await readAboutMe(request, token);

  expect(registered.status()).toBe(201);
  expect(UserSchema.parse(await registered.json())).toMatchObject({
    name,
    email,
  });
  expect(aboutMe).toEqual({
    name,
    aboutMe: "I write notes on the Analytical Engine.",
  });
});

test("ABOUT-2: registering without an About Me leaves it empty", async ({
  request,
}) => {
  const token = await tokenFor(request, freshEmail());

  const aboutMe = await readAboutMe(request, token);

  expect(aboutMe).toEqual({ name, aboutMe: "" });
});

test("ABOUT-3: a logged-in user can change their About Me", async ({
  request,
}) => {
  const email = freshEmail();
  const token = await tokenFor(request, email, "Before");
  const text = "I like engines.\nAnd poetry.";

  const response = await putAboutMe(request, token, { aboutMe: text });

  expect(response.status()).toBe(200);
  expect(AboutMeSchema.parse(await response.json())).toEqual({
    name,
    aboutMe: text,
  });
  expect(await readAboutMe(request, token)).toEqual({ name, aboutMe: text });
  expect((await logIn(request, email)).status()).toBe(200);
});

test("ABOUT-4: changing the About Me cannot change the name, email or password", async ({
  request,
}) => {
  const email = freshEmail();
  const token = await tokenFor(request, email, "Before");

  const withEmail = await putAboutMe(request, token, {
    aboutMe: "x",
    email: "eve@example.com",
  });
  const withName = await putAboutMe(request, token, {
    aboutMe: "x",
    name: "Eve",
  });
  const withPassword = await putAboutMe(request, token, {
    aboutMe: "x",
    password: "a whole new password",
  });

  await expectApiError(withEmail, 400, "validation_failed");
  await expectApiError(withName, 400, "validation_failed");
  await expectApiError(withPassword, 400, "validation_failed");
  const me = await request.get(`${apiURL}/users/me`, {
    headers: bearer(token),
  });
  expect(UserSchema.parse(await me.json())).toMatchObject({ name, email });
  expect(await readAboutMe(request, token)).toEqual({
    name,
    aboutMe: "Before",
  });
  expect((await logIn(request, email)).status()).toBe(200);
});

test("ABOUT-5: an About Me has at most 1000 characters", async ({
  request,
}) => {
  const token = await tokenFor(request, freshEmail(), "Before");
  const tooLongEmail = freshEmail();

  const tooLongRegister = await register(
    request,
    tooLongEmail,
    "a".repeat(1001),
  );
  const tooLongPut = await putAboutMe(request, token, {
    aboutMe: "a".repeat(1001),
  });

  await expectApiError(tooLongRegister, 400, "validation_failed");
  await expectApiError(tooLongPut, 400, "validation_failed");
  expect((await logIn(request, tooLongEmail)).status()).toBe(401);
  expect(await readAboutMe(request, token)).toEqual({
    name,
    aboutMe: "Before",
  });
  const longestRegister = await register(
    request,
    freshEmail(),
    "a".repeat(1000),
  );
  const longestPut = await putAboutMe(request, token, {
    aboutMe: "a".repeat(1000),
  });
  expect(longestRegister.status()).toBe(201);
  expect(longestPut.status()).toBe(200);
});

test("ABOUT-6: the About Me routes need a valid session", async ({
  request,
}) => {
  // Signed with a key the api does not have (from jwt.io).
  const foreign =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
  const headers = [{}, bearer("not-a-jwt"), bearer(foreign)];

  for (const header of headers) {
    const read = await request.get(`${apiURL}/users/me/about`, {
      headers: header,
    });
    const write = await request.put(`${apiURL}/users/me/about`, {
      headers: header,
      data: { aboutMe: "x" },
    });

    await expectApiError(read, 401, "unauthenticated");
    await expectApiError(write, 401, "unauthenticated");
  }
});

test("ABOUT-7: a visitor can write an About Me when registering", async ({
  page,
}) => {
  const email = freshEmail();
  await page.goto(`${webURL}/register`);

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page
    .getByRole("textbox", { name: "About me" })
    .fill("I write notes on the Analytical Engine.");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  const [emailed] = await waitForEmails(page.request, email);
  const link = emailed === undefined ? undefined : linksIn(emailed)[0];
  await page.goto(link?.toString() ?? `${webURL}/verify-email`);
  await expect(
    page.getByRole("heading", { name: "Your email is verified" }),
  ).toBeVisible();
  await webLogIn(page, email);
  await page.getByRole("link", { name: "About me" }).click();

  await expect(page).toHaveURL(/\/about-me$/);
  await expect(page.getByRole("heading", { name: "About me" })).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
  await expect(
    page.getByText("I write notes on the Analytical Engine."),
  ).toBeVisible();
});

test("ABOUT-8: an empty About Me says so", async ({ page }) => {
  const email = freshEmail();
  await register(page.request, email);
  await webLogIn(page, email);

  await openAboutMe(page);

  await expect(
    page.getByText("You have not written anything about yourself yet."),
  ).toBeVisible();
});

test("ABOUT-9: a visitor can change their About Me in Edit personal details", async ({
  page,
}) => {
  const email = freshEmail();
  await register(page.request, email, "Before");
  await webLogIn(page, email);

  await page.getByRole("link", { name: "Edit personal details" }).click();

  await expect(page).toHaveURL(/\/personal-details$/);
  await expect(
    page.getByRole("heading", { name: "Edit personal details" }),
  ).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  const box = page.getByRole("textbox", { name: "About me" });
  await expect(box).toHaveValue("Before");
  await box.fill("I like engines.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/about-me$/);
  await expect(page.getByText("I like engines.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("I like engines.")).toBeVisible();
});

test("ABOUT-10: Edit personal details cannot change the email or password", async ({
  page,
}) => {
  const email = freshEmail();
  await register(page.request, email);
  await webLogIn(page, email);

  await page.goto(`${webURL}/personal-details`);

  await expect(page.getByRole("textbox", { name: "About me" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await expect(page.getByLabel("Name")).toHaveCount(0);
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await expect(page.locator("input[type=password]")).toHaveCount(0);
});

test("ABOUT-11: the About Me field checks its length before sending", async ({
  page,
}) => {
  const message = "About me has at most 1000 characters.";
  const email = freshEmail();
  const unsent = freshEmail();
  await register(page.request, email, "Before");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(apiURL) && request.method() !== "GET") {
      sent.push(request.url());
    }
  });

  await page.goto(`${webURL}/register`);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(unsent);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("textbox", { name: "About me" }).fill("a".repeat(1001));
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(message)).toBeVisible();
  // The message is tied to the About me field, not just shown on the page.
  await expect(
    page.getByRole("textbox", { name: "About me" }),
  ).toHaveAccessibleDescription(message);
  await expect(page).toHaveURL(/\/register$/);
  expect(sent).toEqual([]);
  expect((await logIn(page.request, unsent)).status()).toBe(401);

  await webLogIn(page, email);
  sent.length = 0;
  await page.goto(`${webURL}/personal-details`);
  const box = page.getByRole("textbox", { name: "About me" });
  await expect(box).toHaveValue("Before");
  await box.fill("a".repeat(1001));
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText(message)).toBeVisible();
  await expect(box).toHaveAccessibleDescription(message);
  await expect(page).toHaveURL(/\/personal-details$/);
  expect(sent).toEqual([]);
  await openAboutMe(page);
  await expect(page.getByText("Before")).toBeVisible();
});

test("ABOUT-12: the About Me pages need a logged-in visitor", async ({
  page,
}) => {
  for (const path of ["/about-me", "/personal-details"]) {
    await page.goto(`${webURL}${path}`);

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  }
});

test("ABOUT-13: an About Me is shown as plain text", async ({ page }) => {
  const email = freshEmail();
  const text = "<b>Hi</b> <script>alert(1)</script>\nSecond line";
  await register(page.request, email, text);
  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  await webLogIn(page, email);

  await openAboutMe(page);

  const shown = page.getByText("<b>Hi</b> <script>alert(1)</script>");
  await expect(shown).toBeVisible();
  expect(await shown.innerText()).toBe(text);
  await expect(page.locator("main b")).toHaveCount(0);
  await expect(page.locator("main script")).toHaveCount(0);
  expect(dialogs).toBe(0);
});

test("ABOUT-14: the About me page has an edit button", async ({ page }) => {
  const email = freshEmail();
  await register(page.request, email, "Before");
  await webLogIn(page, email);
  await openAboutMe(page);

  await page.getByRole("button", { name: "Edit" }).click();

  await expect(page).toHaveURL(/\/personal-details$/);
  const box = page.getByRole("textbox", { name: "About me" });
  await expect(box).toHaveValue("Before");
  await box.fill("After");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/about-me$/);
  await expect(page.getByText("After")).toBeVisible();
});

test("ABOUT-15: changing the About Me refuses a null character", async ({
  request,
}) => {
  const token = await tokenFor(request, freshEmail());
  expect(
    (await putAboutMe(request, token, { aboutMe: "I like engines." })).status(),
  ).toBe(200);

  const response = await putAboutMe(request, token, {
    aboutMe: "x\u0000y",
  });

  await expectApiError(response, 400, "validation_failed");
  expect((await readAboutMe(request, token)).aboutMe).toBe("I like engines.");
});

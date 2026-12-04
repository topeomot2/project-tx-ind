import { test } from "@playwright/test";
import { expect, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { newestToken } from "./mail.ts";

// specs/product/theme.md: light and dark themes in the web app. THEME-1 is
// the tracer bullet: make it work first.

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

async function fillLogIn(page: Page, email: string, withPassword = password) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(withPassword);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Logs Ada in through the web app; ends on the welcome page. */
async function logInAda(page: Page, email: string) {
  await fillLogIn(page, email);
  await expect(
    page.getByRole("heading", { name: `Welcome, ${name}` }),
  ).toBeVisible();
}

const themeSelect = (page: Page) =>
  page.getByRole("combobox", { name: "Theme", exact: true });

/** "Theme" shows this option. */
async function expectThemeShows(page: Page, label: string) {
  await expect(themeSelect(page).locator("option:checked")).toHaveText(label);
}

async function choose(page: Page, label: "System" | "Light" | "Dark") {
  await themeSelect(page).selectOption({ label });
}

// Colours. The browser gives computed colours in any CSS syntax; a 1x1
// canvas turns each into sRGB bytes, and the maths below runs in Node.

type Rgba = [number, number, number, number];

interface Painted {
  /** The canvas colour, then the background of each ancestor, outermost first. */
  backgrounds: Rgba[];
}

interface Border {
  side: string;
  /** Drawn at all: a width above zero and a style other than none or hidden. */
  painted: boolean;
  colour: Rgba;
}

interface Measured extends Painted {
  what: string;
  /** The element's whole text, to find the messages the spec names. */
  content: string;
  text: Rgba;
  /** Every edge, for inputs, textareas, selects and buttons. */
  borders: Border[] | undefined;
}

interface Snapshot {
  scheme: string;
  body: Painted;
  elements: Measured[];
}

/** Reads the colours of the page, and of every element the spec names. */
async function snapshot(page: Page, withElements: boolean): Promise<Snapshot> {
  return page.evaluate((all) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) {
      throw new Error("No 2d canvas");
    }
    const rgba = (colour: string): [number, number, number, number] => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "rgba(0, 0, 0, 0)";
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(
        0,
        0,
        1,
        1,
      ).data;
      return [r, g, b, a / 255];
    };
    const probe = document.createElement("div");
    probe.style.backgroundColor = "Canvas";
    document.documentElement.append(probe);
    const canvasColour = rgba(getComputedStyle(probe).backgroundColor);
    probe.remove();
    // CSS opacity multiplies down the tree; a colour is drawn with the
    // opacity of its element times that of every ancestor.
    const opacity = (element: Element): number => {
      let product = 1;
      for (
        let at: Element | null = element;
        at !== null;
        at = at.parentElement
      ) {
        product *= Number.parseFloat(getComputedStyle(at).opacity);
      }
      return product;
    };
    const faded = (
      [r, g, b, a]: [number, number, number, number],
      by: number,
    ): [number, number, number, number] => [r, g, b, a * by];
    const painted = (element: Element) => {
      const chain: Element[] = [];
      for (
        let at: Element | null = element;
        at !== null;
        at = at.parentElement
      ) {
        chain.unshift(at);
      }
      return {
        backgrounds: [
          canvasColour,
          ...chain.map((at) =>
            faded(rgba(getComputedStyle(at).backgroundColor), opacity(at)),
          ),
        ],
      };
    };
    const describedIds = new Set(
      [...document.querySelectorAll("[aria-describedby]")].flatMap((field) =>
        (field.getAttribute("aria-describedby") ?? "").split(/\s+/),
      ),
    );
    const selector =
      "h1, h2, h3, h4, h5, h6, p, label, a, button, input, textarea, select, [role='alert']";
    const elements = all
      ? [...document.body.querySelectorAll("*")]
          .filter(
            (element) =>
              element.matches(selector) ||
              (element.id !== "" && describedIds.has(element.id)),
          )
          .filter((element) => element.checkVisibility())
          .filter(
            (element) =>
              !(element instanceof HTMLInputElement) ||
              element.type !== "hidden",
          )
          .map((element) => {
            const style = getComputedStyle(element);
            const control = element.matches("input, textarea, select, button");
            return {
              what: `<${element.tagName.toLowerCase()}> ${element.textContent
                .trim()
                .slice(0, 40)}`,
              content: element.textContent.trim(),
              text: faded(rgba(style.color), opacity(element)),
              borders: control
                ? ["top", "right", "bottom", "left"].map((side) => {
                    const width = Number.parseFloat(
                      style.getPropertyValue(`border-${side}-width`),
                    );
                    const line = style.getPropertyValue(`border-${side}-style`);
                    return {
                      side,
                      painted:
                        width > 0 && line !== "none" && line !== "hidden",
                      colour: faded(
                        rgba(style.getPropertyValue(`border-${side}-color`)),
                        opacity(element),
                      ),
                    };
                  })
                : undefined,
              ...painted(element),
            };
          })
      : [];
    return {
      scheme: getComputedStyle(document.documentElement).colorScheme,
      body: painted(document.body),
      elements,
    };
  }, withElements);
}

/** Paints `top` over the opaque colour `under`. */
function over(top: Rgba, under: Rgba): Rgba {
  const [r, g, b, a] = top;
  return [
    r * a + under[0] * (1 - a),
    g * a + under[1] * (1 - a),
    b * a + under[2] * (1 - a),
    1,
  ];
}

/** The opaque colour behind an element: every background painted in order. */
function behind({ backgrounds }: Painted): Rgba {
  const [first = [255, 255, 255, 1], ...rest] = backgrounds;
  return rest.reduce(
    (under, top) => over(top, under),
    over(first, [255, 255, 255, 1]),
  );
}

/** WCAG 2.2 relative luminance. */
function luminance([r, g, b]: Rgba): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.2 contrast ratio. */
function contrast(a: Rgba, b: Rgba): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/** "dark" or "light" as the spec defines them, or what the page is instead. */
async function pageTheme(page: Page): Promise<string> {
  const { scheme, body } = await snapshot(page, false);
  const lum = luminance(behind(body));
  if (scheme === "dark" && lum < 0.05) {
    return "dark";
  }
  if (scheme === "light" && lum > 0.8) {
    return "light";
  }
  return `neither: color-scheme ${scheme}, body luminance ${lum.toFixed(3)}`;
}

async function expectTheme(page: Page, theme: "light" | "dark") {
  await expect.poll(() => pageTheme(page)).toBe(theme);
}

/**
 * Every text and border on the page that is below the spec's contrast, and
 * every expected message that was not measured.
 */
async function unreadable(
  page: Page,
  where: string,
  messages: readonly string[] = [],
): Promise<string[]> {
  const { body, elements } = await snapshot(page, true);
  const pageBackground = behind(body);
  const missing = messages
    .filter((message) => !elements.some((e) => e.content === message))
    .map((message) => `${where}: "${message}" was not measured`);
  return missing.concat(
    elements.flatMap((element) => {
      const background = behind(element);
      const text = contrast(over(element.text, background), background);
      const problems: string[] = [];
      if (text < 4.5) {
        problems.push(`${where}: ${element.what}: text ${text.toFixed(2)}:1`);
      }
      for (const edge of element.borders ?? []) {
        if (!edge.painted) {
          problems.push(`${where}: ${element.what}: no ${edge.side} border`);
          continue;
        }
        const border = contrast(
          over(edge.colour, pageBackground),
          pageBackground,
        );
        if (border < 3) {
          problems.push(
            `${where}: ${element.what}: ${edge.side} border ${border.toFixed(2)}:1`,
          );
        }
      }
      return problems;
    }),
  );
}

/** The field messages of WEB-3 and WEB-16. */
const registerMessages = [
  "Enter a name of 1 to 100 characters.",
  "Enter a valid email address.",
  "A password has 15 to 128 characters.",
] as const;
const changePasswordMessages = [
  "Enter your current password.",
  "A password has 15 to 128 characters.",
  "The new passwords do not match.",
] as const;

const general = "Something went wrong. Try again.";

/** Every page and message of THEME-6 in one theme, in a fresh browser. */
async function unreadableIn(
  browser: Browser,
  theme: "Light" | "Dark",
  email: string,
): Promise<string[]> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const found: string[] = [];
  const check = async (where: string, messages: readonly string[] = []) => {
    await expectTheme(page, theme === "Dark" ? "dark" : "light");
    found.push(...(await unreadable(page, `${theme} ${where}`, messages)));
  };

  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Create an account" }),
  ).toBeVisible();
  await choose(page, theme);
  await check("/register");
  await page.getByLabel("Name").fill("  ");
  await page.getByLabel("Email").fill("ada");
  await page.getByLabel("Password").fill("p".repeat(14));
  await page.getByRole("button", { name: "Create account" }).click();
  for (const message of registerMessages) {
    await expect(page.getByText(message, { exact: true })).toBeVisible();
  }
  await check("/register with field messages", registerMessages);

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await check("/login");
  await fillLogIn(page, freshEmail());
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is wrong.",
  );
  await check("/login with wrong credentials");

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
  await expect(page.getByRole("alert")).toHaveText(general);
  await check("/login with the general error");
  await page.unrouteAll();

  await logInAda(page, email);
  await check("/");
  await page.goto("/about-me");
  await expect(page.getByRole("heading", { name: "About me" })).toBeVisible();
  await check("/about-me");
  await page.goto("/personal-details");
  await expect(
    page.getByRole("heading", { name: "Edit personal details" }),
  ).toBeVisible();
  await check("/personal-details");
  await page.goto("/change-password");
  await expect(
    page.getByRole("heading", { name: "Change password" }),
  ).toBeVisible();
  await check("/change-password");
  await page.getByLabel("Current password", { exact: true }).fill("");
  await page.getByLabel("New password", { exact: true }).fill("p".repeat(14));
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("something else entirely");
  await page.getByRole("button", { name: "Change password" }).click();
  for (const message of changePasswordMessages) {
    await expect(page.getByText(message, { exact: true })).toBeVisible();
  }
  await check("/change-password with field messages", changePasswordMessages);

  await context.close();
  return found;
}

test("THEME-1: the app follows a dark system setting", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

  await expectTheme(page, "dark");
  await expectThemeShows(page, "System");
});
test("THEME-2: the app follows a light system setting", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });

  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

  await expectTheme(page, "light");
  await expectThemeShows(page, "System");
});
test("THEME-3: a chosen theme wins over the system setting and stays after a reload", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

  await choose(page, "Dark");
  await expectTheme(page, "dark");
  await expectThemeShows(page, "Dark");
  await page.reload();
  await expectTheme(page, "dark");
  await expectThemeShows(page, "Dark");
  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Create an account" }),
  ).toBeVisible();
  await expectTheme(page, "dark");
  await expectThemeShows(page, "Dark");

  await page.emulateMedia({ colorScheme: "dark" });
  await choose(page, "Light");
  await expectTheme(page, "light");
  await expectThemeShows(page, "Light");
  await page.reload();
  await expectTheme(page, "light");
  await expectThemeShows(page, "Light");
});
test('THEME-4: choosing "System" follows the system again, as it changes', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await choose(page, "Dark");
  await expectTheme(page, "dark");

  await choose(page, "System");
  await expectTheme(page, "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectTheme(page, "dark");
  await page.reload();

  await expectThemeShows(page, "System");
  await expectTheme(page, "dark");
});
test("THEME-5: the theme choice is on every page, logged in or not", async ({
  browser,
}) => {
  const visitor = await (await browser.newContext()).newPage();
  const ada = await (await browser.newContext()).newPage();
  const email = await createAda(ada);
  await logInAda(ada, email);
  const visits: [Page, string, string][] = [
    [visitor, "/register", "Create an account"],
    [visitor, "/login", "Log in"],
    [ada, "/", `Welcome, ${name}`],
    [ada, "/about-me", "About me"],
    [ada, "/personal-details", "Edit personal details"],
    [ada, "/change-password", "Change password"],
  ];
  const picks = ["Dark", "Light"] as const;
  const last = new Map<Page, string>();

  for (const [index, [page, path, heading]] of visits.entries()) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();

    await expect(themeSelect(page)).toHaveCount(1);
    await expect(themeSelect(page).locator("option")).toHaveText([
      "System",
      "Light",
      "Dark",
    ]);
    await expectThemeShows(page, last.get(page) ?? "System");
    const pick = picks[index % picks.length] ?? "Dark";
    await choose(page, pick);
    await expectThemeShows(page, pick);
    last.set(page, pick);
  }
});
test("THEME-6: text is readable in both themes", async ({ browser, page }) => {
  test.slow();
  const email = await createAda(page);

  const found = [
    ...(await unreadableIn(browser, "Light", email)),
    ...(await unreadableIn(browser, "Dark", email)),
  ];

  expect(found).toEqual([]);
});

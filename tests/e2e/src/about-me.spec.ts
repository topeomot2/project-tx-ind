import { test } from "@playwright/test";

// specs/product/about-me.md: the About Me through the api, then through
// the web app. ABOUT-7 is the tracer bullet: make it work first.

test.fixme("ABOUT-1: registering with an About Me keeps it", () => undefined);
test.fixme("ABOUT-2: registering without an About Me leaves it empty", () =>
  undefined);
test.fixme("ABOUT-3: a logged-in user can change their About Me", () =>
  undefined);
test.fixme("ABOUT-4: changing the About Me cannot change the name, email or password", () =>
  undefined);
test.fixme("ABOUT-5: an About Me has at most 1000 characters", () => undefined);
test.fixme("ABOUT-6: the About Me routes need a valid session", () =>
  undefined);
test.fixme("ABOUT-7: a visitor can write an About Me when registering", () =>
  undefined);
test.fixme("ABOUT-8: an empty About Me says so", () => undefined);
test.fixme("ABOUT-9: a visitor can change their About Me in Edit personal details", () =>
  undefined);
test.fixme("ABOUT-10: Edit personal details cannot change the email or password", () =>
  undefined);
test.fixme("ABOUT-11: the About Me field checks its length before sending", () =>
  undefined);
test.fixme("ABOUT-12: the About Me pages need a logged-in visitor", () =>
  undefined);
test.fixme("ABOUT-13: an About Me is shown as plain text", () => undefined);
test.fixme("ABOUT-14: the About me page has an edit button", () => undefined);

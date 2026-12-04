/** The part of the browser's Storage the theme store needs. */
export type ThemeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** What the visitor picked in "Theme". See specs/product/theme.md. */
export type ThemeChoice = "system" | "light" | "dark";

/** The theme a page is shown in. */
export type Theme = "light" | "dark";

/** Keeps the theme choice in storage. See specs/modules/web-theme.md. */
export interface ThemeStore {
  /** The kept choice, or "system" when none is kept. */
  choice(): ThemeChoice;
  /** Keeps "light" or "dark"; "system" forgets the choice. */
  choose(choice: ThemeChoice): void;
}

export interface ThemeStoreDeps {
  storage: ThemeStorage;
}

const key = "theme";

export function createThemeStore({ storage }: ThemeStoreDeps): ThemeStore {
  return {
    choice() {
      try {
        const kept = storage.getItem(key);
        if (kept === "light" || kept === "dark") {
          return kept;
        }
        if (kept !== null) {
          storage.removeItem(key);
        }
      } catch {
        // Storage is blocked: nothing is kept.
      }
      return "system";
    },
    choose(choice) {
      try {
        if (choice === "system") {
          storage.removeItem(key);
        } else {
          storage.setItem(key, choice);
        }
      } catch {
        // Storage is blocked: the choice is not kept.
      }
    },
  };
}

/** The theme to show for a choice and the system setting. */
export function resolveTheme(
  choice: ThemeChoice,
  systemPrefersDark: boolean,
): Theme {
  if (choice === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  return choice;
}

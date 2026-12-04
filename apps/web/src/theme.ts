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

export const createThemeStore: (deps: ThemeStoreDeps) => ThemeStore = () => {
  throw new Error("NotImplemented");
};

/** The theme to show for a choice and the system setting. */
export const resolveTheme: (
  choice: ThemeChoice,
  systemPrefersDark: boolean,
) => Theme = () => {
  throw new Error("NotImplemented");
};

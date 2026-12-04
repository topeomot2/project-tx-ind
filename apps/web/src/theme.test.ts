import { describe, it } from "vitest";
import { expect } from "vitest";
import { createThemeStore, type ThemeStorage } from "./theme.ts";
import { memoryStorage } from "./testing/memory-storage.ts";

// specs/modules/web-theme.md: examples. Use memoryStorage from
// ./testing/memory-storage.ts for the storage.

/** A storage whose every method throws, as when storage is blocked. */
function blockedStorage(): ThemeStorage {
  const blocked = (): never => {
    throw new Error("SecurityError: storage is blocked");
  };
  return { getItem: blocked, setItem: blocked, removeItem: blocked };
}

describe("theme store", () => {
  it("WTHEME-1: a kept choice is read back", () => {
    const storage = memoryStorage();
    const store = createThemeStore({ storage });

    store.choose("dark");
    const dark = store.choice();
    store.choose("light");
    const light = store.choice();
    const later = createThemeStore({ storage }).choice();

    expect(dark).toBe("dark");
    expect(light).toBe("light");
    expect(later).toBe("light");
    expect(storage.items.get("theme")).toBe("light");
  });
  it("WTHEME-2: choosing system forgets the choice", () => {
    const storage = memoryStorage();
    const store = createThemeStore({ storage });
    store.choose("dark");

    store.choose("system");

    expect(store.choice()).toBe("system");
    expect(storage.items.has("theme")).toBe(false);
  });
  it("WTHEME-3: a missing or damaged value means system", () => {
    const empty = memoryStorage();
    expect(createThemeStore({ storage: empty }).choice()).toBe("system");

    for (const damaged of ["blue", ""]) {
      const storage = memoryStorage();
      storage.setItem("theme", damaged);

      const choice = createThemeStore({ storage }).choice();

      expect(choice).toBe("system");
      expect(storage.items.has("theme")).toBe(false);
    }
  });
  it("WTHEME-4: blocked storage means system and does not throw", () => {
    const store = createThemeStore({ storage: blockedStorage() });

    const choice = store.choice();

    expect(choice).toBe("system");
    expect(() => {
      store.choose("dark");
    }).not.toThrow();
  });
});

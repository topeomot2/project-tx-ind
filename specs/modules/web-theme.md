---
id: WTHEME
status: approved
issue: 41
contracts: []
---

# Web theme store

Where it lives: `apps/web/src/theme.ts`

## Purpose

Keeps the visitor's theme choice in browser storage, and works out which
theme to show from that choice and the system setting
(`specs/product/theme.md`). The "System" theme is shown by CSS alone,
with the `prefers-color-scheme` media query, so it follows the system as
it changes. Only a chosen `"light"` or `"dark"` is set as `data-theme` on
the root element, and it wins over the media query; `"system"` removes
`data-theme`.

## Interface

### Exports

| Export             | Kind     | Summary                                                                 |
| ------------------ | -------- | ----------------------------------------------------------------------- |
| `createThemeStore` | function | `createThemeStore({ storage })`: a `ThemeStore`                         |
| `ThemeStore`       | type     | `choice()`, `choose(choice)`                                            |
| `ThemeChoice`      | type     | `"system" \| "light" \| "dark"`                                         |
| `resolveTheme`     | function | `resolveTheme(choice, systemPrefersDark: boolean)`: `"light" \| "dark"` |

- `storage` has `getItem`, `setItem` and `removeItem`, like
  `localStorage`, which the app passes.
- `choice(): ThemeChoice`: the kept choice, or `"system"` when none is
  kept.
- `choose(choice)`: keeps `"light"` or `"dark"` under the storage key
  `"theme"`; `"system"` removes the key.
- `resolveTheme`: `"light"` and `"dark"` give themselves; `"system"` gives
  `"dark"` when `systemPrefersDark`, else `"light"`.

### Error modes

| Situation                                   | Result                                                             |
| ------------------------------------------- | ------------------------------------------------------------------ |
| Nothing kept                                | `choice()` is `"system"`                                           |
| The kept value is not `"light"` or `"dark"` | `choice()` is `"system"` and the value is removed                  |
| The storage throws (storage blocked)        | `choice()` is `"system"`; `choose` does nothing and does not throw |

### Configuration

- None.

## Examples

Unit tests use the in-memory storage in `src/testing/memory-storage.ts`.

### WTHEME-1: A kept choice is read back

- **Input:** `choose("dark")`, `choice()`; `choose("light")`, `choice()`;
  then `choice()` on a second store over the same storage
- **Expected:** `"dark"`; `"light"`; `"light"`, and the storage holds
  `"theme"` = `"light"`

### WTHEME-2: Choosing system forgets the choice

- **Input:** `choose("dark")`, then `choose("system")`, `choice()`
- **Expected:** `"system"`, and the storage no longer holds `"theme"`

### WTHEME-3: A missing or damaged value means system

- **Input:** `choice()` with nothing kept; with `"theme"` set to
  `"blue"`; with it set to `""`
- **Expected:** `"system"` each time, and the damaged values are removed

### WTHEME-4: Blocked storage means system and does not throw

- **Input:** a storage whose every method throws; `choice()`, then
  `choose("dark")`
- **Expected:** `"system"`, and `choose` returns without throwing

## Invariants

### WTHEME-5: A chosen theme wins, and system follows the system

For every `ThemeChoice` and both values of `systemPrefersDark`:
`resolveTheme` gives the choice itself when it is `"light"` or `"dark"`,
and gives `"dark"` exactly when `systemPrefersDark` when it is `"system"`.

## Safeguards

- None.

## Open questions

- None.

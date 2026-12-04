// The table definitions live in apps/api/migrations/ as .sql files, each
// safe to run more than once. See specs/modules/account-store.md.

/**
 * The `.sql` file names of a folder listing, in the order they run (name
 * order). Names that do not end in `.sql` are left out.
 */
export const migrationOrder: (names: readonly string[]) => string[] = () => {
  throw new Error("NotImplemented");
};

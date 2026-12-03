// Mutation testing on a PR: Stryker runs only on the changed files each
// package's stryker.config.js would mutate anyway. Report-only for now.
import { matchesGlob } from "node:path";

/** A package that runs Stryker, and the globs its config mutates. */
export interface MutationPackage {
  path: string;
  mutate: string[];
}

/**
 * The changed files each package's mutation config covers, relative to
 * the package. A glob starting with `!` excludes; packages with no such
 * file are left out.
 */
export function mutationTargets(
  packages: readonly MutationPackage[],
  changed: readonly string[],
): { path: string; files: string[] }[] {
  return packages.flatMap(({ path, mutate }) => {
    const include = mutate.filter((glob) => !glob.startsWith("!"));
    const exclude = mutate
      .filter((glob) => glob.startsWith("!"))
      .map((glob) => glob.slice(1));
    const files = changed
      .filter((file) => file.startsWith(`${path}/`))
      .map((file) => file.slice(path.length + 1))
      .filter(
        (file) =>
          include.some((glob) => matchesGlob(file, glob)) &&
          !exclude.some((glob) => matchesGlob(file, glob)),
      );
    return files.length === 0 ? [] : [{ path, files }];
  });
}

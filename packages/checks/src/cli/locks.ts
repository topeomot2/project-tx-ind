// Implementation work may not change locked paths (factory.json "locked"),
// and may only fill in fill-only paths (factory.json "fill": test files and
// shared fakes): turn todos into tests and add lines, never change or
// remove a line that was there. Run in CI on pull requests: pnpm check:locks
import {
  fillOnlyFiles,
  fillProblems,
  lockViolations,
  workKind,
} from "../locks.ts";
import {
  baseRef,
  changedFiles,
  git,
  headBranch,
  readText,
  report,
} from "./shared.ts";

interface Manifest {
  locked: { hard: string[]; light: string[] };
  fill: string[];
}

const manifest = JSON.parse(readText("factory.json")) as Manifest;
const branch = headBranch();
const kind = workKind(branch);
const changed = changedFiles();
const deleted = new Set(changedFiles("D"));
const fill =
  kind === "impl"
    ? fillOnlyFiles({
        changedFiles: changed,
        fill: manifest.fill,
        hard: manifest.locked.hard,
      })
    : [];

const violations = lockViolations({
  kind,
  changedFiles: changed.filter((file) => !fill.includes(file)),
  locked: [...manifest.locked.hard, ...manifest.locked.light],
});

function atBase(file: string): string {
  try {
    return git("show", `${baseRef()}:${file}`);
  } catch {
    return ""; // New file: every line is added.
  }
}

const fillViolations = fill.flatMap((file) =>
  fillProblems(
    atBase(file),
    deleted.has(file) ? undefined : readText(file),
  ).map((problem) => `${file}: ${problem}`),
);

report(
  `Branch "${branch}" is implementation work but changes locked files, or ` +
    "changes test lines other than todos. Raise a change request instead, " +
    "or do this on a spec/ branch.",
  [...violations, ...fillViolations],
  `Branch "${branch}" (${kind} work) respects the locks`,
);

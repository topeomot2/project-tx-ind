// A real git repository for tests: a bare one that stands in for GitHub
// behind the broker, and the factory's clone of it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { childEnv } from "../exec.ts";

/** This repo's root, also from Stryker's copy of the package inside it. */
export const REPO_ROOT = (() => {
  let directory = import.meta.dirname;
  while (!existsSync(join(directory, "pnpm-workspace.yaml"))) {
    if (dirname(directory) === directory) throw new Error("no repo root");
    directory = dirname(directory);
  }
  return directory;
})();

export interface TestRepo {
  root: string;
  /** Stands in for the broker's URL: git finds the bare repo at /git. */
  brokerUrl: string;
  repoDir: string;
  git: (cwd: string, ...args: string[]) => string;
  /** Commits a file straight to main on the "GitHub" side. */
  pushToMain: (file: string, text: string) => void;
  /** The commit a branch on the "GitHub" side is at, or "". */
  remoteHead: (branch: string) => string;
}

export function write(root: string, file: string, text: string): void {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function createRepo(files: Record<string, string>): TestRepo {
  const root = mkdtempSync(join(tmpdir(), "orchestrator-"));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      env: childEnv(process.env, "test"),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();

  const remote = join(root, "broker/git");
  const author = join(root, "author");
  const repoDir = join(root, "repo");
  mkdirSync(remote, { recursive: true });
  git(remote, "init", "--quiet", "--bare", "--initial-branch=main");
  git(root, "clone", "--quiet", remote, author);
  git(author, "switch", "--quiet", "-C", "main");
  const pushToMain = (file: string, text: string) => {
    write(author, file, text);
    git(author, "add", "--all");
    git(author, "commit", "--quiet", "-m", `change ${file}`);
    git(author, "push", "--quiet", "origin", "main");
  };
  for (const [file, text] of Object.entries(files)) {
    write(author, file, text);
  }
  pushToMain("README.md", "main\n");
  git(root, "clone", "--quiet", remote, repoDir);
  git(repoDir, "switch", "--quiet", "--detach", "origin/main");

  return {
    root,
    brokerUrl: join(root, "broker"),
    repoDir,
    git,
    pushToMain,
    remoteHead: (branch) =>
      // Named outright: some machines' git refuses to find a bare repository
      // by itself (safe.bareRepository=explicit).
      git(
        root,
        `--git-dir=${remote}`,
        "for-each-ref",
        "--format=%(objectname)",
        `refs/heads/${branch}`,
      ),
  };
}

// One git worktree and branch per task, and the git steps the flow needs.
// Fetches and pushes go through the broker, which holds the GitHub key.
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Transient } from "./errors.ts";
import type { Exec } from "./exec.ts";

export const MAIN = "refs/remotes/origin/main";

export type Sync =
  | { status: "current" }
  /** Main moved; the branch now sits on top of it. */
  | { status: "rebased"; head: string }
  | { status: "conflict"; files: string[] };

export interface Worktree {
  path: string;
  head(): Promise<string>;
  /** Files with changes that are not committed. */
  dirty(): Promise<string[]>;
  /** Files that differ between two commits. */
  changed(from: string, to?: string): Promise<string[]>;
  /** A file's content ID at a commit, or undefined if it is not there. */
  blob(commit: string, file: string): Promise<string | undefined>;
  /** Drops every commit and change after `commit`. */
  reset(commit: string): Promise<void>;
  commitAll(message: string): Promise<void>;
  /** Commits on the branch that main does not have. */
  ahead(): Promise<number>;
  /** The commit of main this branch starts from. */
  mergeBase(): Promise<string>;
  /** Fetches main and rebases onto it. A conflict leaves the branch as it was. */
  sync(): Promise<Sync>;
  /** Pushes HEAD to `branch` unless GitHub already has it there. */
  push(branch: string): Promise<void>;
}

export async function createWorktree({
  exec,
  env,
  signal,
  repoDir,
  path,
  issue,
  broker,
  runId,
}: {
  exec: Exec;
  env: Record<string, string>;
  signal: AbortSignal;
  repoDir: string;
  path: string;
  issue: number;
  broker: { url: string; token: string };
  runId: string;
}): Promise<Worktree> {
  const branch = `task/${String(issue)}`;
  const remote = `${broker.url}/git`;

  async function run(
    cwd: string,
    args: string[],
    { allowFailure = false, remoteAccess = false } = {},
  ) {
    const result = await exec("git", args, {
      cwd,
      signal,
      env: remoteAccess ? withBroker(env, broker.token, runId) : env,
    });
    if (result.code === 0 || allowFailure) return result;
    const failure = `git ${args.slice(0, 2).join(" ")} failed: ${result.output.trim()}`;
    // A refusal is an answer; anything else on the way there may pass.
    throw remoteAccess && !/\[(?:remote )?rejected\]/.test(result.output)
      ? new Transient(failure)
      : new Error(failure);
  }
  const git = async (...args: string[]) =>
    (await run(path, args)).stdout.trim();
  const lines = (text: string) =>
    text.split("\n").filter((line) => line !== "");
  const fetchMain = () =>
    run(repoDir, ["fetch", "--quiet", remote, `+refs/heads/main:${MAIN}`], {
      remoteAccess: true,
    });

  async function open(): Promise<void> {
    if (existsSync(join(path, ".git"))) {
      // A killed git leaves its lock, and maybe half a rebase.
      const lock = await git(
        "rev-parse",
        "--path-format=absolute",
        "--git-path",
        "index.lock",
      );
      rmSync(lock, { force: true });
      await run(path, ["rebase", "--abort"], { allowFailure: true });
      return;
    }
    await fetchMain();
    await run(repoDir, ["worktree", "prune"]);
    const known = await run(
      repoDir,
      ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
      { allowFailure: true },
    );
    await run(
      repoDir,
      known.code === 0
        ? ["worktree", "add", "--quiet", path, branch]
        : [
            "worktree",
            "add",
            "--quiet",
            "--no-track",
            "-b",
            branch,
            path,
            MAIN,
          ],
    );
  }
  await open();

  const head = () => git("rev-parse", "HEAD");
  return {
    path,
    head,
    dirty: async () =>
      lines((await run(path, ["status", "--porcelain"])).stdout).map((line) =>
        line.slice(3),
      ),
    changed: async (from, to = "HEAD") =>
      lines(await git("diff", "--name-only", "--no-renames", from, to)),
    blob: async (commit, file) => {
      const found = await run(
        path,
        ["rev-parse", "--verify", "--quiet", `${commit}:${file}`],
        { allowFailure: true },
      );
      return found.code === 0 ? found.stdout.trim() : undefined;
    },
    reset: async (commit) => {
      await git("reset", "--quiet", "--hard", commit);
      await git("clean", "-fdq");
    },
    commitAll: async (message) => {
      await git("add", "--all");
      await git("commit", "--quiet", "-m", message);
    },
    ahead: async () =>
      Number(await git("rev-list", "--count", `${MAIN}..HEAD`)),
    mergeBase: () => git("merge-base", MAIN, "HEAD"),
    sync: async () => {
      await fetchMain();
      const behind = await git("rev-list", "--count", `HEAD..${MAIN}`);
      if (behind === "0") return { status: "current" };
      const rebase = await run(path, ["rebase", MAIN], { allowFailure: true });
      if (rebase.code === 0) return { status: "rebased", head: await head() };
      const files = lines(await git("diff", "--name-only", "--diff-filter=U"));
      await git("rebase", "--abort");
      return { status: "conflict", files };
    },
    push: async (to) => {
      const ref = `refs/heads/${to}`;
      const sha = await head();
      const listed = await run(path, ["ls-remote", remote, ref], {
        remoteAccess: true,
      });
      const there = listed.stdout.split("\t")[0]?.trim() ?? "";
      if (there === sha) return;
      // Only over the commit we just saw, never over someone else's push.
      await run(
        path,
        [
          "push",
          "--quiet",
          `--force-with-lease=${ref}:${there}`,
          remote,
          `HEAD:${ref}`,
        ],
        { remoteAccess: true },
      );
    },
  };
}

/**
 * Adds the broker's headers to git's settings. In the environment and not in
 * the arguments, which every process on the box can list.
 */
function withBroker(
  env: Record<string, string>,
  token: string,
  event: string,
): Record<string, string> {
  const count = Number(env["GIT_CONFIG_COUNT"] ?? "0");
  const out = { ...env, GIT_CONFIG_COUNT: String(count + 2) };
  return {
    ...out,
    [`GIT_CONFIG_KEY_${String(count)}`]: "http.extraHeader",
    [`GIT_CONFIG_VALUE_${String(count)}`]: `Authorization: Bearer ${token}`,
    [`GIT_CONFIG_KEY_${String(count + 1)}`]: "http.extraHeader",
    [`GIT_CONFIG_VALUE_${String(count + 1)}`]: `x-factory-event: ${event}`,
  };
}

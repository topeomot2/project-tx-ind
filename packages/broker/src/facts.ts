// Reads the facts the policy needs from GitHub (label events, PRs, check
// runs) and parses them at the edge, so policy.ts only sees plain values.
import { z } from "zod";
import type { GitHub } from "./github.ts";
import type { CheckRun, LabelEvent, PullFacts } from "./policy.ts";

const PAGE = 100;

const IssueEventSchema = z.object({
  id: z.number(),
  event: z.string(),
  actor: z.object({ login: z.string() }).nullable(),
  label: z.object({ name: z.string() }).optional(),
});

const IssueSchema = z.object({
  number: z.number(),
  pull_request: z.object({}).loose().optional(),
});

const PullSchema = z.object({
  number: z.number(),
  state: z.string(),
  draft: z.boolean().optional(),
  base: z.object({ ref: z.string() }),
  head: z.object({
    ref: z.string(),
    sha: z.string(),
    repo: z.object({ full_name: z.string() }).nullable(),
  }),
});

const CheckRunsSchema = z.object({
  check_runs: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      status: z.string(),
      conclusion: z.string().nullable(),
    }),
  ),
});

export interface RepoFacts {
  labelEvents(issue: number): Promise<LabelEvent[]>;
  /** Whether the number is a pull request (GitHub numbers both alike). */
  isPull(issue: number): Promise<boolean>;
  pull(number: number): Promise<PullFacts>;
  checkRuns(sha: string): Promise<CheckRun[]>;
}

export function createRepoFacts(github: GitHub, repo: string): RepoFacts {
  async function pages<T>(
    path: (page: number) => string,
    read: (body: unknown) => T[],
  ): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const items = read(await github.rest("GET", path(page)));
      all.push(...items);
      if (items.length < PAGE) return all;
    }
  }

  return {
    labelEvents: (issue) =>
      pages(
        (page) =>
          `/repos/${repo}/issues/${String(issue)}/events?per_page=${String(PAGE)}&page=${String(page)}`,
        (body) =>
          z
            .array(IssueEventSchema)
            .parse(body)
            .map((event) => ({
              id: event.id,
              event: event.event,
              actor: event.actor?.login ?? "",
              label: event.label?.name,
            })),
      ),
    isPull: async (issue) =>
      IssueSchema.parse(
        await github.rest("GET", `/repos/${repo}/issues/${String(issue)}`),
      ).pull_request !== undefined,
    pull: async (number) => {
      const pr = PullSchema.parse(
        await github.rest("GET", `/repos/${repo}/pulls/${String(number)}`),
      );
      return {
        state: pr.state,
        draft: pr.draft ?? false,
        base: pr.base.ref,
        head: pr.head.ref,
        headRepo: pr.head.repo?.full_name,
        headSha: pr.head.sha,
      };
    },
    checkRuns: (sha) =>
      pages(
        (page) =>
          `/repos/${repo}/commits/${sha}/check-runs?per_page=${String(PAGE)}&page=${String(page)}`,
        (body) => CheckRunsSchema.parse(body).check_runs,
      ),
  };
}

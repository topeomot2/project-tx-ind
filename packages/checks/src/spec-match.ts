// A spec PR must say what the owner approved on its spec issue: the same
// requirements, the same contracts, and an issue body unchanged since the
// owner added the "approved" label (recorded by the approval workflow).
import { createHash } from "node:crypto";

/** The Spec and Contracts sections of a spec issue's body. */
export interface IssueSections {
  spec: string;
  contracts: string;
}

/**
 * The text under the issue's `## Spec` and `## Contracts` headings, each
 * up to the next `##` heading (`###` headings stay inside). A missing
 * section is empty.
 */
export function issueSections(body: string): IssueSections {
  const sections = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of body.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading?.[1] !== undefined) {
      current = [];
      sections.set(heading[1].toLowerCase(), current);
    } else {
      current?.push(line);
    }
  }
  const text = (name: string) => (sections.get(name) ?? []).join("\n").trim();
  return { spec: text("spec"), contracts: text("contracts") };
}

/** Whitespace collapsed to one space, trimmed. */
function normalise(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Each requirement in a spec (`### SHOP-1: title`), with its title and
 * body up to the next `###` or `##` heading. The `[draft]` mark at the
 * end of the heading is dropped and whitespace collapsed, so wrapping never counts as a change.
 */
export function requirementTexts(spec: string): Map<string, string> {
  const requirements = new Map<string, string>();
  let id: string | undefined;
  let lines: string[] = [];
  const close = () => {
    if (id !== undefined) {
      requirements.set(id, normalise(lines.join("\n")));
    }
  };
  for (const line of spec.split(/\r?\n/)) {
    if (/^#{2,3}\s/.test(line)) {
      close();
      const match = /^###\s+(?:~~)?([A-Z][A-Z0-9]*-\d+):\s*(.*)$/.exec(line);
      id = match?.[1];
      lines = [(match?.[2] ?? "").replace(/\s*\[draft\]\s*$/, "")];
    } else {
      lines.push(line);
    }
  }
  close();
  return requirements;
}

/**
 * Requirements a spec PR adds or changes that differ from the approved
 * issue, are missing from it, or that the issue has and the PR lacks.
 */
export function specMatchProblems(
  approved: ReadonlyMap<string, string>,
  changed: ReadonlyMap<string, string>,
): string[] {
  const problems: string[] = [];
  for (const [id, text] of changed) {
    const wanted = approved.get(id);
    if (wanted === undefined) {
      problems.push(`${id} is not in the approved issue`);
    } else if (wanted !== text) {
      problems.push(`${id} differs from the approved issue`);
    }
  }
  for (const id of approved.keys()) {
    if (!changed.has(id)) {
      problems.push(`${id} is in the approved issue but not in this PR`);
    }
  }
  return problems;
}

/**
 * Contract code in the issue's Contracts section that the PR's changed
 * contract files do not contain (whitespace ignored). An empty section or
 * "None." approves no contract change at all.
 */
export function contractMatchProblems(
  contracts: string,
  changedContracts: readonly string[],
): string[] {
  const blocks = [...contracts.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(
    (match) => normalise(match[1] ?? ""),
  );
  if (blocks.length === 0) {
    return changedContracts.length === 0
      ? []
      : ["a contract changed that the issue did not approve"];
  }
  const files = normalise(changedContracts.join("\n"));
  return blocks
    .filter((block) => !files.includes(block))
    .map(
      (block) =>
        `the PR's contract files do not contain the approved contract ` +
        `"${block.slice(0, 60)}${block.length > 60 ? "…" : ""}"`,
    );
}

/** One comment on an issue: who wrote it, and what it says. */
export interface IssueComment {
  author: string;
  body: string;
}

const RECORD = /approved-body: sha256:([0-9a-f]+)/;

/**
 * The issue body hash recorded when the owner approved the issue: the
 * last `approved-body: sha256:<hex>` line written by the builder app.
 * Records by anyone else do not count.
 */
export function recordedBodyHash(
  comments: readonly IssueComment[],
  builder: string,
): string | undefined {
  return comments
    .filter((comment) => comment.author === builder)
    .map((comment) => RECORD.exec(comment.body)?.[1])
    .filter((hash): hash is string => hash !== undefined)
    .at(-1);
}

/** The hash the approval workflow records for an issue body. */
export function bodyHash(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

/** Whether the issue still says what the owner approved. */
export function approvalCurrentProblems(
  body: string,
  recorded: string | undefined,
): string[] {
  if (recorded === undefined) {
    return [
      "no approval was recorded for this issue; the owner removes and adds " +
        'the "approved" label to record it',
    ];
  }
  return bodyHash(body) === recorded
    ? []
    : [
        "the issue changed after approval; the owner must remove and add " +
          'the "approved" label again',
      ];
}

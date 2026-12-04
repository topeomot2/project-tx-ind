// The weekly digest (CHK-74): prints {"title","body"} for an issue listing
// the PRs merged in the last 7 days that no approver approved or merged,
// or nothing when there are none.
// Run: pnpm factory:digest   (needs gh and GH_TOKEN)
import { digestBody, type MergedPr } from "../digest.ts";
import { approvers, repository } from "./approval.ts";
import { ghApi, prop, reviewsOf, str } from "./github.ts";

const repo = repository();
const day = (date: Date) => date.toISOString().slice(0, 10);
const to = new Date();
const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);

const found = ghApi(
  `search/issues?q=${encodeURIComponent(`repo:${repo} is:pr is:merged merged:>=${day(from)}`)}&per_page=100`,
  ".items[] | {number, title, url: .html_url}",
);
const prs: MergedPr[] = found.map((item) => {
  const number = Number(prop(item, "number"));
  const [pr] = ghApi(
    `repos/${repo}/pulls/${String(number)}`,
    '{mergedBy: (.merged_by.login // "")}',
  );
  return {
    number,
    title: str(item, "title"),
    url: str(item, "url"),
    mergedBy: str(pr, "mergedBy"),
    approvedBy: reviewsOf(repo, number)
      .filter((review) => review.state === "APPROVED")
      .map((review) => review.author),
  };
});

const week = { from: day(from), to: day(to) };
const body = digestBody(prs, approvers(), week);
if (body !== undefined) {
  console.log(
    JSON.stringify({
      title: `Weekly digest: PRs merged without the owner, ${week.from} to ${week.to}`,
      body,
    }),
  );
}

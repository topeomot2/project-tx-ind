// The whole life of a task, on one page:
//
//   plan x2 -> judge -> (owner's OK) -> implement -> gates -> review -> ship
//
// Each `step` is stored when it ends. After a crash this runs again from the
// top and takes the stored results, so the loops, counts and limits come out
// the same and the work goes on where it stopped.
import { z } from "zod";
import type { Autonomy } from "./config.ts";
import { Blocked } from "./errors.ts";
import { GateResultSchema, StallRule, type GateResult } from "./gates.ts";
import type { Input } from "./prompts.ts";
import {
  JudgedPlanSchema,
  PlanSchema,
  ReviewSchema,
  WorkSchema,
  type JudgedPlan,
  type Plan,
  type Review,
  type Work,
} from "./schemas.ts";
import type { Sync } from "./worktree.ts";

/** Review rejections before the task goes back to the planners, once. */
export const MAX_REJECTIONS = 3;
/** Times the planners answer a change request before the owner is asked. */
export const MAX_CHANGE_REQUESTS = 3;

export interface Shipped {
  reason: string;
  url?: string | undefined;
}

export interface StepContext {
  /** The worktree's commit when the step first began. */
  startSha: string;
  /** Whether an earlier run of this step was cut off. */
  interrupted: boolean;
}

/** Everything a finished task's PR is written from. */
export interface Built {
  plan: JudgedPlan;
  work: Work;
  review: Review;
}

/** What the flow stands on. task.ts makes the real one; tests fake it. */
export interface Helpers {
  autonomy: Autonomy;
  /** The owner's comments on a resumed task, or empty. */
  ownerNotes: string;
  step<T extends z.ZodType>(
    key: string,
    schema: T,
    work: (context: StepContext) => Promise<z.infer<T>>,
  ): Promise<z.infer<T>>;
  /** Throws Failed if main itself does not install and check green. */
  baseline(): Promise<void>;
  plan(role: "plannerA" | "plannerB", extra: readonly Input[]): Promise<Plan>;
  judge(
    plans: readonly [Plan, Plan],
    extra: readonly Input[],
    context: StepContext,
  ): Promise<JudgedPlan>;
  planGates(startSha: string): Promise<GateResult>;
  /** Waits for the owner's OK on the nth plan of this attempt. */
  ownerApproval(plan: JudgedPlan, version: number): void;
  /** Marks the plan's specs approved; returns the commit they are locked at. */
  lockSpecs(plan: JudgedPlan): Promise<string>;
  implement(
    plan: JudgedPlan,
    feedback: readonly Input[],
    context: StepContext,
  ): Promise<Work>;
  gates(lockedAt: string): Promise<GateResult>;
  /** `previous` is the review of an earlier version, after a fix. */
  review(plan: JudgedPlan, work: Work, previous?: Review): Promise<Review>;
  /** The findings that must be fixed: sure enough, and blocking. */
  blockers(review: Review): Review["findings"];
  sync(context: StepContext): Promise<Sync>;
  ship(built: Built): Promise<Shipped>;
}

const SyncSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("current") }),
  z.object({ status: z.literal("rebased"), head: z.string() }),
  z.object({ status: z.literal("conflict"), files: z.array(z.string()) }),
]);
const ShippedSchema = z.object({
  reason: z.string(),
  url: z.string().optional(),
});

export async function runFlow(f: Helpers): Promise<Shipped> {
  await f.step("baseline", z.null(), async () => {
    await f.baseline();
    return null;
  });
  let extra: Input[] =
    f.ownerNotes === ""
      ? []
      : [{ label: "the owner's comments", text: f.ownerNotes }];
  let rejected = false;
  let changeRequests = 0;
  for (let version = 1; ; version++) {
    const plan = await makePlan(f, `v${String(version)}`, extra);
    if (f.autonomy === "ask") f.ownerApproval(plan, version);
    const built = await build(f, `v${String(version)}`, plan);
    if (built.status === "approved") {
      return f.step("ship", ShippedSchema, () => f.ship({ plan, ...built }));
    }
    // Back to the planners: once after the last rejection, and a few times
    // for lines of the plan that turned out wrong.
    if (built.status === "rejected") {
      if (rejected) {
        throw new Blocked(
          "the reviewer still rejects the work after a new plan",
        );
      }
      rejected = true;
    } else if (++changeRequests > MAX_CHANGE_REQUESTS) {
      throw new Blocked(
        `${String(changeRequests)} change requests: the plan does not settle`,
      );
    }
    extra = [
      { label: "the plan so far", text: plan.plan },
      { label: built.status.replace("_", " "), text: built.why },
    ];
  }
}

async function makePlan(
  f: Helpers,
  version: string,
  extra: readonly Input[],
): Promise<JudgedPlan> {
  // Side by side, and neither sees the other's. Both end before either's
  // failure is thrown, so no agent is left running.
  const [a, b] = await Promise.allSettled([
    f.step(`${version} plan A`, PlanSchema, () => f.plan("plannerA", extra)),
    f.step(`${version} plan B`, PlanSchema, () => f.plan("plannerB", extra)),
  ]);
  if (a.status === "rejected") throw a.reason;
  if (b.status === "rejected") throw b.reason;

  const stall = new StallRule();
  let problems: Input[] = [];
  // The gates check everything since the first turn began.
  let from: string | undefined;
  for (let turn = 1; ; turn++) {
    const key = `${version} judge ${String(turn)}`;
    const plan = await f.step(
      key,
      JudgedPlanSchema.extend({ startSha: z.string() }),
      async (context) => {
        const judged = await f.judge(
          [a.value, b.value],
          [...extra, ...problems],
          context,
        );
        return { ...judged, startSha: context.startSha };
      },
    );
    const since = (from ??= plan.startSha);
    if (plan.status === "blocked") {
      throw new Blocked(
        `planning: ${plan.blocked?.reason ?? "no reason given"}`,
      );
    }
    const gates = await f.step(`${key} gates`, GateResultSchema, () =>
      f.planGates(since),
    );
    if (gates.failures.length === 0) return plan;
    stall.record(gates);
    problems = failed(gates);
  }
}

type BuildEnd =
  | { status: "approved"; work: Work; review: Review }
  | { status: "rejected" | "change_request"; why: string };

async function build(
  f: Helpers,
  version: string,
  plan: JudgedPlan,
): Promise<BuildEnd> {
  let lockedAt = await f.step(`${version} lock specs`, z.string(), () =>
    f.lockSpecs(plan),
  );
  const stall = new StallRule();
  let feedback: Input[] | undefined = [];
  let work: Work | undefined;
  let review: Review | undefined;
  // The last review that sent the work back, for the next one to check.
  let rejected: Review | undefined;
  let rejections = 0;
  let conflicts = 0;
  for (let turn = 1; ; turn++) {
    const key = `${version} turn ${String(turn)}`;

    // No feedback means the code did not change except by a clean rebase.
    if (work === undefined || feedback !== undefined) {
      const given: Input[] = feedback ?? [];
      work = await f.step(`${key} implement`, WorkSchema, (context) =>
        f.implement(plan, given, context),
      );
      review = undefined;
      if (work.status === "change_request") {
        return {
          status: "change_request",
          why: JSON.stringify(work.changeRequests, null, 2),
        };
      }
      if (work.status === "stuck") {
        throw new Blocked(
          `the implementer is stuck: ${work.failures.map((x) => `${x.check} (${x.tried})`).join("; ")}`,
        );
      }
    }

    // A failing gate goes straight back and is not a rejection.
    const gates = await f.step(`${key} gates`, GateResultSchema, () =>
      f.gates(lockedAt),
    );
    if (gates.failures.length > 0) {
      stall.record(gates);
      feedback = failed(gates);
      continue;
    }

    if (review === undefined) {
      const done = work;
      const earlier = rejected;
      review = await f.step(`${key} review`, ReviewSchema, () =>
        f.review(plan, done, earlier),
      );
      const blockers = f.blockers(review);
      if (blockers.length > 0) {
        rejected = review;
        const why = JSON.stringify(blockers, null, 2);
        if (blockers.some((finding) => finding.changeRequest)) {
          return { status: "change_request", why };
        }
        if (++rejections >= MAX_REJECTIONS) return { status: "rejected", why };
        feedback = [{ label: "the reviewer's findings", text: why }];
        continue;
      }
    }

    const sync = await f.step(`${key} sync`, SyncSchema, (context) =>
      f.sync(context),
    );
    if (sync.status === "current") return { status: "approved", work, review };
    if (sync.status === "rebased") {
      lockedAt = sync.head;
      feedback = undefined;
    } else if (++conflicts > 1) {
      throw new Blocked(
        `main conflicts with this task again: ${sync.files.join(", ")}`,
      );
    } else {
      feedback = [
        {
          label: "merge conflict",
          text: `Main moved, and \`git rebase origin/main\` stops on a conflict in:\n${sync.files.join("\n")}\nRun that rebase, resolve each conflict so both changes hold, and finish it.`,
        },
      ];
    }
  }
}

function failed(gates: GateResult): Input[] {
  return gates.failures.map(({ check, output }) => ({
    label: `failing check: ${check}`,
    text: output,
  }));
}

import { describe, expect, it } from "vitest";
import { mutationTargets } from "./mutation.ts";

describe("mutation on changed files", () => {
  it("CHK-56: mutation runs only on changed files the package mutates", () => {
    const packages = [
      {
        path: "packages/checks",
        mutate: ["src/**/*.ts", "!src/**/*.test.ts", "!src/cli/**"],
      },
      { path: "apps/web", mutate: ["src/client.ts"] },
    ];

    expect(
      mutationTargets(packages, [
        "packages/checks/src/owner-review.ts",
        "packages/checks/src/owner-review.test.ts",
        "packages/checks/src/cli/owner-review.ts",
        "apps/api/src/app.ts",
      ]),
    ).toEqual([{ path: "packages/checks", files: ["src/owner-review.ts"] }]);
  });
});

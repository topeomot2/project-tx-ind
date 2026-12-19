import { describe, expect, it } from "vitest";
import { parseEnv } from "./config.ts";

const valid = {
  GITHUB_REPO: "o/r",
  GITHUB_APP_ID: "1",
  GITHUB_INSTALLATION_ID: "2",
  GITHUB_APP_PRIVATE_KEY:
    "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
  ANTHROPIC_API_KEY: "sk-ant-x",
  BROKER_ORCHESTRATOR_TOKEN: "o".repeat(32),
  BROKER_AGENT_TOKEN: "a".repeat(32),
  OWNERS: "owner, other ",
  REQUIRED_CHECKS: "Check,Locks",
};

describe("parseEnv", () => {
  it("reads lists, unescapes the key and fills defaults", () => {
    const env = parseEnv(valid);
    expect(env.OWNERS).toEqual(["owner", "other"]);
    expect(env.REQUIRED_CHECKS).toEqual(["Check", "Locks"]);
    expect(env.GITHUB_APP_PRIVATE_KEY).toBe(
      "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    );
    expect(env.PORT).toBe(8787);
    expect(env.BASE_BRANCH).toBe("main");
    expect(env.PUSH_PREFIXES).toEqual(["task", "wip", "shadow"]);
    expect(env.PR_PREFIXES).toEqual(["task"]);
    expect(env.BOT_LABELS).toEqual(["needs-human", "factory:working"]);
    expect(env.MAX_TIME_MINUTES).toBe(720);
    expect(env.MAX_BUDGET_USD).toBe(200);
    expect(env.ANTHROPIC_UPSTREAM).toBe("https://api.anthropic.com");
  });

  it("accepts multi-digit ids and longer names", () => {
    const env = parseEnv({
      ...valid,
      GITHUB_REPO: "owner-1/repo.name",
      GITHUB_APP_ID: "12345",
      GITHUB_INSTALLATION_ID: "67890",
    });
    expect(env.GITHUB_REPO).toBe("owner-1/repo.name");
    expect(env.GITHUB_API).toBe("https://api.github.com");
    expect(env.GITHUB_GIT).toBe("https://github.com");
  });

  it("drops empty items from lists", () => {
    expect(parseEnv({ ...valid, OWNERS: "a,,b," }).OWNERS).toEqual(["a", "b"]);
  });

  it("refuses short tokens and names the variable, not the value", () => {
    expect(() =>
      parseEnv({ ...valid, BROKER_AGENT_TOKEN: "short-secret" }),
    ).toThrow(/BROKER_AGENT_TOKEN: must be at least 32 characters/);
    expect(() =>
      parseEnv({ ...valid, BROKER_AGENT_TOKEN: "short-secret" }),
    ).not.toThrow(/short-secret/);
  });

  it("refuses the same token for agents and the orchestrator", () => {
    expect(() =>
      parseEnv({
        ...valid,
        BROKER_AGENT_TOKEN: valid.BROKER_ORCHESTRATOR_TOKEN,
      }),
    ).toThrow(/must differ/);
  });

  it.each([
    ["GITHUB_REPO", "not-a-repo"],
    ["GITHUB_REPO", "o/r/x"],
    ["GITHUB_REPO", "/o/r"],
    ["GITHUB_APP_ID", "1a"],
    ["GITHUB_APP_ID", "a1"],
    ["GITHUB_INSTALLATION_ID", "2x"],
    ["GITHUB_INSTALLATION_ID", "x2"],
    ["GITHUB_APP_ID", "abc"],
    ["GITHUB_APP_PRIVATE_KEY", "nope"],
    ["OWNERS", " , "],
    ["REQUIRED_CHECKS", ""],
  ])("refuses a bad %s", (name, value) => {
    expect(() => parseEnv({ ...valid, [name]: value })).toThrow(name);
  });

  it("trims the Anthropic key", () => {
    expect(
      parseEnv({ ...valid, ANTHROPIC_API_KEY: "  sk-ant-x\n" })
        .ANTHROPIC_API_KEY,
    ).toBe("sk-ant-x");
  });

  it.each(["sk-ant\u00a0x", "sk ant", "sk-ant-\u200bx", ""])(
    "refuses an Anthropic key that cannot go in a header: %j",
    (key) => {
      expect(() => parseEnv({ ...valid, ANTHROPIC_API_KEY: key })).toThrow(
        "ANTHROPIC_API_KEY: must be printable ASCII with no spaces",
      );
    },
  );

  it("refuses a missing key", () => {
    const rest: Record<string, string> = { ...valid };
    delete rest["ANTHROPIC_API_KEY"];
    expect(() => parseEnv(rest)).toThrow("ANTHROPIC_API_KEY");
  });
});

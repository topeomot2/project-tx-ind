// The model is held to the JSON schemas beside the skills; the flow parses
// with the ones in schemas.ts. They must say the same.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  JudgedPlanSchema,
  PlanSchema,
  ReviewSchema,
  WorkSchema,
} from "./schemas.ts";
import { REPO_ROOT } from "./testing/repo.ts";

interface Shape {
  type: string | string[];
  enum?: unknown[] | undefined;
  fields?: Record<string, Shape> | undefined;
  items?: Shape | undefined;
}

const NodeSchema = z.object({
  type: z.union([z.string(), z.array(z.string())]).optional(),
  enum: z.array(z.unknown()).optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
  items: z.unknown().optional(),
  anyOf: z.array(z.unknown()).optional(),
});

/** A JSON schema without descriptions and number ranges. */
function shapeOf(schema: unknown): Shape {
  const node = NodeSchema.parse(schema);
  if (node.anyOf !== undefined) {
    const shapes = node.anyOf.map(shapeOf);
    const real = shapes.find((shape) => shape.type !== "null");
    const types = shapes.flatMap((shape) => shape.type).toSorted();
    return { ...real, type: types };
  }
  const type = node.type ?? "string";
  return {
    type: Array.isArray(type) ? type.toSorted() : type,
    enum: node.enum?.toSorted(),
    fields:
      node.properties &&
      Object.fromEntries(
        Object.entries(node.properties).map(([key, value]) => [
          key,
          shapeOf(value),
        ]),
      ),
    items: node.items === undefined ? undefined : shapeOf(node.items),
  };
}

describe("the reply schemas", () => {
  it.each([
    ["plan/planner.schema.json", PlanSchema],
    ["plan/judge.schema.json", JudgedPlanSchema],
    ["implement/output.schema.json", WorkSchema],
    ["review/output.schema.json", ReviewSchema],
  ])("%s", (file, schema) => {
    const path = join(REPO_ROOT, ".agents/v2/skills", file);
    const json: unknown = JSON.parse(readFileSync(path, "utf8"));
    expect(shapeOf(z.toJSONSchema(schema))).toEqual(shapeOf(json));
  });
});

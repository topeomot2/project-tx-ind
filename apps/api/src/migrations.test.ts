import { describe, expect, it } from "vitest";
import { migrationOrder } from "./migrations.ts";

describe("migrationOrder", () => {
  it("STORE-12: migration files run in name order", () => {
    const names = ["0002_b.sql", "README.md", "0001_a.sql", "0010_c.sql"];

    const order = migrationOrder(names);

    expect(order).toEqual(["0001_a.sql", "0002_b.sql", "0010_c.sql"]);
  });
});

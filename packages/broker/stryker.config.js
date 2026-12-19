import base from "@repo/config/stryker";

// server.ts only wires real dependencies together; the logic it starts is in
// the tested modules.
export default {
  ...base,
  mutate: ["src/**/*.ts", "!src/**/*.test.ts", "!src/server.ts"],
};

// Beside WCL-19 in client.property.test.ts, whose unexpected statuses all
// carry a body that is not a User: here the body is fine, so only the
// status can make the answer unexpected.
import { describe, expect, it } from "vitest";
import { createApiClient } from "./client.ts";
import { fakeFetch } from "./testing/fake-fetch.ts";

const user = {
  id: "0b6c8d62-6f43-4f53-9c4b-3a1d8f2e9a10",
  name: "Ada King",
  email: "ada@example.com",
};

describe("api client update name, with a valid User in the body", () => {
  it.each([201, 202, 203, 206, 299, 403, 500])(
    "throws for the unexpected status %i",
    async (status) => {
      const fake = fakeFetch({ status, json: user });
      const client = createApiClient({ baseUrl: "/api", fetch: fake.fetch });

      await expect(
        client.updateName("T", { name: "Ada King" }),
      ).rejects.toThrow(`Unexpected ${String(status)}`);
      // The request went out; the answer is what was unexpected.
      expect(fake.sent).toHaveLength(1);
    },
  );
});

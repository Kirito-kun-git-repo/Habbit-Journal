import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { CLIENT_OPTIONS } from "./client";

describe("CLIENT_OPTIONS", () => {
  it("gives up on a failed read after one try, at once", async () => {
    let calls = 0;
    const client = createClient("http://db.test", "anon-key", {
      ...CLIENT_OPTIONS,
      global: {
        ...CLIENT_OPTIONS.global,
        fetch: async () => {
          calls += 1;
          throw new TypeError("Failed to fetch");
        },
      },
    });
    const started = Date.now();
    const { error, status } = await client.from("habits").select("*");
    expect(error).not.toBeNull();
    expect(status).toBe(0);
    expect(calls).toBe(1);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

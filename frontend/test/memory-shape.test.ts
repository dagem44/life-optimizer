import { describe, expect, it } from "vitest";
import { memorySchema } from "../../shared/schema.ts";

describe("memory saved before the avoid note existed", () => {
  it("still loads, rather than being quarantined", () => {
    const old = { kind: "memory", facts: [], core: { about: "Senior at Temple", people: "SQ", now: "", style: "" }, asked: [], updatedAt: "" };
    const read = memorySchema.parse(old);
    expect(read.core).toMatchObject({ about: "Senior at Temple", people: "SQ", avoid: "" });
  });
});

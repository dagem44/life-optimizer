import { describe, expect, it } from "vitest";
import { memorySchema, sectionSchema } from "../../shared/schema.ts";

describe("memory saved before the avoid note existed", () => {
  it("still loads, rather than being quarantined", () => {
    const old = { kind: "memory", facts: [], core: { about: "Senior at Temple", people: "SQ", now: "", style: "" }, asked: [], updatedAt: "" };
    const read = memorySchema.parse(old);
    expect(read.core).toMatchObject({ about: "Senior at Temple", people: "SQ", avoid: "" });
  });
});

describe("sections saved before the map could be tuned", () => {
  it("still load, with nothing leaned toward or away from", () => {
    const old = { kind: "section", id: "values", name: "Values", icon: "values", color: "#ffd9a0", shows: ["worship"], hidden: false, order: 2 };
    expect(sectionSchema.parse(old)).toMatchObject({ id: "values", prefer: [], avoid: [], intent: "" });
  });
});

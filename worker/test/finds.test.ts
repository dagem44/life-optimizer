import { describe, expect, it } from "vitest";
import { findsPrompt, MOST_FINDS, readFinds, type Looking } from "../../shared/finds.ts";

const today = "2026-12-18";
const looking: Looking = {
  date: today,
  where: "Temple University, Philadelphia",
  notes: { about: "CS senior", people: "", now: "Job hunting", style: "", avoid: "Doesn't drink, so no bars" },
  sections: [
    { id: "mind", name: "Mind", intent: "Learning something properly" },
    { id: "money", name: "Money", intent: "Ways to bring money in" },
  ],
  already: ["Sit in the reading room"],
};
const wrap = (finds: unknown) => `Here's what I found.\n\n{"finds":${JSON.stringify(finds)}}\n\nHope that helps.`;

describe("what's actually on this week", () => {
  it("takes a dated, checkable find", () => {
    const out = readFinds(wrap([{ title: "Go to the free Thursday evening", reason: "The museum opens late and it's free", section: "mind", wants: "museum", url: "https://philamuseum.org/visit/free-evenings", startsAt: "2026-12-18T17:00" }]), looking, today);
    expect(out[0]).toMatchObject({
      kind: "mission", title: "Go to the free Thursday evening", section: "mind",
      wants: "museum", url: "https://philamuseum.org/visit/free-evenings", startsAt: "2026-12-18T17:00", state: "open",
    });
  });

  it("throws out anything he can't go and check", () => {
    const out = readFinds(wrap([
      { title: "A thing with no link", reason: "x", section: "mind", wants: "museum", url: "", startsAt: "" },
      { title: "A thing behind a search", reason: "x", section: "mind", wants: "museum", url: "https://google.com/search?q=museum", startsAt: "" },
      { title: "A thing on plain http", reason: "x", section: "mind", wants: "museum", url: "http://example.com/x", startsAt: "" },
    ]), looking, today);
    expect(out).toHaveLength(0);
  });

  it("throws out a part of the map he doesn't have", () => {
    expect(readFinds(wrap([{ title: "Go somewhere", reason: "x", section: "nightlife", wants: "cafe", url: "https://example.com/a", startsAt: "" }]), looking, today)).toHaveLength(0);
  });

  it("won't put the same thing on his map twice", () => {
    expect(readFinds(wrap([{ title: "sit in the reading room", reason: "x", section: "mind", wants: "library", url: "https://example.com/a", startsAt: "" }]), looking, today)).toHaveLength(0);
  });

  it("drops a made-up time rather than saving a broken one", () => {
    const out = readFinds(wrap([{ title: "Go on Thursday", reason: "x", section: "mind", wants: "museum", url: "https://example.com/a", startsAt: "sometime Thursday" }]), looking, today);
    expect(out[0]).not.toHaveProperty("startsAt");
  });

  it("keeps it to a few", () => {
    const many = Array.from({ length: 8 }, (_, n) => ({ title: `Find ${n}`, reason: "x", section: "mind", wants: "museum", url: `https://example.com/${n}`, startsAt: "" }));
    expect(readFinds(wrap(many), looking, today)).toHaveLength(MOST_FINDS);
  });

  it("writes nothing when the answer isn't an answer", () => {
    expect(readFinds("I couldn't find anything this week.", looking, today)).toHaveLength(0);
    expect(readFinds("{ not json", looking, today)).toHaveLength(0);
    expect(readFinds(wrap([]), looking, today)).toHaveLength(0);
  });

  it("tells it where he is, what he's turned down, and to bring a link", () => {
    const said = findsPrompt(looking);
    expect(said).toContain("Temple University, Philadelphia");
    expect(said).toContain("Doesn't drink");
    expect(said).toContain("they will be shown and can check");
    expect(said).toContain("An empty list is a good answer");
  });
});

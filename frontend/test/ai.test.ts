import { describe, expect, it } from "vitest";
import { cleanQuery, mightNeedLookup, oneQuestion, readNoticed, unbacked, withoutSentences, soundsLikeCrisis } from "../../shared/mind.ts";
import { isOwnApp, isPublicAddress, pageText } from "../server/ai.ts";
import { parseEventPage, philadelphia } from "../../shared/events.ts";

describe("what leaves the device", () => {
  it("never includes his name or his people's names", () => {
    expect(cleanQuery("Maya's interview tips for Sam a@b.co", ["Sam Lee", "Maya"])).toBe("interview tips for");
    expect(cleanQuery("samurai history", ["Sam"])).toBe("samurai history");
  });
});

describe("the bridge", () => {
  it("only opens public addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "172.20.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "nonsense"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    expect(isPublicAddress("151.101.1.69")).toBe(true);
    expect(isPublicAddress("2606:4700::1111")).toBe(true);
  });

  it("only answers the app itself", () => {
    const own = { host: "localhost:5173", "x-life-optimizer": "1" };
    expect(isOwnApp(own)).toBe(true);
    expect(isOwnApp({ ...own, origin: "https://evil.example" })).toBe(false);
    expect(isOwnApp({ ...own, host: "evil.example" })).toBe(false);
    expect(isOwnApp({ host: "localhost:5173" })).toBe(false);
  });

  it("keeps the words of a page and drops its code", () => {
    expect(pageText("<script>x()</script><p>A &amp; B&#39;s</p>")).toBe("A & B's");
  });
});

describe("reading the model's answer", () => {
  it("survives broken or hostile output", () => {
    expect(readNoticed("{oops", "hi")).toEqual({ noticed: [], people: [] });
    expect(readNoticed('{"noticed":[null,{"quote":5}],"people":"x"}', "hi")).toEqual({ noticed: [], people: [] });
  });
  it("only keeps people and hours he actually mentioned", () => {
    const raw = JSON.stringify({ noticed: [], people: [{ name: "Maya", hours_together: 3, going_on: "", activity: "", closeness: "medium" }, { name: "Bob", hours_together: 2, going_on: "", activity: "", closeness: "light" }] });
    expect(readNoticed(raw, "saw Maya for 3 hours").people).toEqual([{ name: "Maya", hours: 3, goingOn: "", activity: "", closeness: "medium" }]);
    expect(readNoticed(raw, "saw Maya today").people[0]!.hours).toBe(0);
  });
});

describe("the conversation", () => {
  it("asks one thing at a time", () => {
    expect(oneQuestion("That sounds heavy, and I think you already know why. What would you lose? And when did it start?"))
      .toBe("That sounds heavy, and I think you already know why. What would you lose?");
  });
  it("looks up facts, not feelings", () => {
    expect(mightNeedLookup("how did the Ethiopian church start?")).toBe(true);
    expect(mightNeedLookup("why do I always quit things halfway?")).toBe(false);
    expect(mightNeedLookup("I felt good today")).toBe(false);
  });
});

describe("safety", () => {
  it("catches danger without catching everyday talk", () => {
    for (const t of ["I want to die", "i don’t want to be here anymore", "thinking about suicide", "I keep hurting myself"]) expect(soundsLikeCrisis(t), t).toBe(true);
    for (const t of ["this workout is killing me", "I'm dying to try that place", "I cut my sugar"]) expect(soundsLikeCrisis(t), t).toBe(false);
  });
});

describe("campus events", () => {
  const page = (where: string) => `<title>Book Club | Temple Now</title><div class="page__calendar-event__recur-date"><time> Thursday, December 17, 2026 12:30 pm // 1:30 pm </time></div><div class="page__calendar-event__location"> <a>${where} <span>See Map +</span></a></div>`;
  it("reads time and place, and skips events with no address", () => {
    expect(parseEventPage(page("Learning Center &#47; &#47; 580 Meetinghouse Rd. &#47; &#47; Ambler &#47; &#47; PA"), "https://x")).toMatchObject({
      title: "Book Club", venue: "Learning Center", address: "580 Meetinghouse Rd., Ambler, PA",
      startsAt: "2026-12-17T17:30:00.000Z", endsAt: "2026-12-17T18:30:00.000Z",
    });
    expect(parseEventPage(page("Online"), "https://x")).toBeNull();
    expect(philadelphia("2026-07-01", 9, 0)).toBe("2026-07-01T13:00:00.000Z");
  });
});

describe("the particular place he named", () => {
  const raw = (exact_place: string) => JSON.stringify({ people: [], noticed: [{ quote: "q", topic: "faith", statement: "You", kind: "identity", said_strongly: true, section: "values", mission: "Go", why: "w", place: "worship", exact_place }] });
  it("is kept only when it came from his own words", () => {
    const said = "I'm Ethiopian Orthodox and miss church";
    expect(readNoticed(raw("Ethiopian Orthodox church"), said).noticed[0]!.look).toBe("Ethiopian Orthodox church");
    expect(readNoticed(raw("Greek Orthodox church"), said).noticed[0]!.look).toBeUndefined();
    expect(readNoticed(raw("church"), said).noticed[0]!.look).toBeUndefined();
  });
});

describe("made-up dates and figures", () => {
  const page = ["Timkat is celebrated on January 19, or January 20 in a leap year."];
  it("catches what the lookup never said", () => {
    expect(unbacked("It's usually around February 2nd.", page, [])).toEqual(["2", "February"]);
    expect(unbacked("It's on January 19, or 20 in a leap year.", page, [])).toEqual([]);
  });
  it("trusts his own numbers and leaves ordinary talk alone", () => {
    expect(unbacked("3 hours with her, 10 minutes alone. Which did you need?", [], [])).toEqual([]);
    expect(unbacked("You said $1,200 a month.", [], ["I make 1200 a month"])).toEqual([]);
    expect(unbacked("It began in 1632 and costs $40.", [], [])).toEqual(["1632", "40"]);
  });
  it("takes out only the sentence that leans on it", () => {
    expect(withoutSentences("It marks the baptism of Jesus. It falls on February 2nd. Have you been?", ["February"])).toBe("It marks the baptism of Jesus. Have you been?");
  });
});

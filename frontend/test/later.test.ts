import { describe, expect, it } from "vitest";
import { pushedTo } from "../src/pages/Today.tsx";
import type { Quest } from "../../shared/schema.ts";

const quest = (time: string): Quest =>
  ({ id: "q", time, title: "Write one cover letter", detail: "", area: "work", minutes: 25, done: false });

describe("pushing a quest to later today", () => {
  it("moves it two hours on", () => {
    expect(pushedTo(quest("09:00"), "09:00")).toBe("11:00");
  });

  it("counts from now when the quest's own time has already gone", () => {
    expect(pushedTo(quest("07:30"), "14:10")).toBe("16:15");
  });

  it("rounds to the quarter hour without slipping back an hour", () => {
    // 55 minutes past, rounded on its own, gives :00 of the same hour, which would move
    // the thing earlier rather than later.
    expect(pushedTo(quest("12:55"), "12:55")).toBe("15:00");
    expect(pushedTo(quest("12:50"), "12:50")).toBe("14:45");
  });

  it("offers nothing when there's no night left to move it into", () => {
    expect(pushedTo(quest("23:00"), "23:00")).toBeNull();
    expect(pushedTo(quest("21:30"), "01:20")).toBeNull();
  });

  it("still works in the small hours, which belong to the day before", () => {
    // The app's day turns over at four, so 00:30 is late on the previous day.
    expect(pushedTo(quest("21:30"), "21:30")).toBe("23:30");
  });
});

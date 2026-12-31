import { describe, expect, it } from "vitest";
import { createInteractiveActivity } from "./interactiveActivity";

describe("session renewal activity", () => {
  it("only requests renewal for a visible recently active browser, never for idle polls", () => {
    let now = 0;
    const activity = createInteractiveActivity(() => now);
    expect(activity.recent(false)).toBe(false);
    expect(activity.recent(true)).toBe(false);
    activity.mark();
    expect(activity.recent(true)).toBe(true);
    now = 15_001;
    expect(activity.recent(true)).toBe(false);
    activity.mark();
    expect(activity.recent(false)).toBe(false);
    expect(activity.recent(true)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { markStepDone, reopenStep } from "./cookingProgress";

describe("cooking progression", () => {
  it("advances to the next unfinished step without requiring all earlier steps", () => {
    expect(markStepDone(0, [2], 4)).toEqual({ active: 1, completed: [0, 2] });
    expect(markStepDone(1, [0, 2], 4)).toEqual({
      active: 3,
      completed: [0, 1, 2],
    });
  });

  it("wraps to an earlier unfinished step, holds the current step on completion, and allows undo", () => {
    const next = markStepDone(2, [1], 3);
    expect(next).toEqual({ active: 0, completed: [1, 2] });
    const all = markStepDone(next.active, next.completed, 3);
    expect(all).toEqual({ active: 0, completed: [0, 1, 2] });
    expect(reopenStep(all.active, all.completed, 3)).toEqual({
      active: 0,
      completed: [1, 2],
    });
  });

  it("removes duplicates and invalid indices without mutating input", () => {
    const done = Object.freeze([-1, 3, 1, 1]);
    expect(markStepDone(0, done, 3)).toEqual({
      active: 2,
      completed: [0, 1],
    });
    expect(done).toEqual([-1, 3, 1, 1]);
    expect(markStepDone(1, [1], 0)).toEqual({ active: -1, completed: [] });
    expect(reopenStep(1, [1], 0)).toEqual({ active: -1, completed: [] });
  });
});

/** Ephemeral cooking-session progress, indexed against the current instruction lines. */
function normalized(completed: readonly number[], count: number): number[] {
  return [
    ...new Set(
      completed.filter(
        (index) => Number.isInteger(index) && index >= 0 && index < count,
      ),
    ),
  ].sort((a, b) => a - b);
}

export function markStepDone(
  active: number,
  completed: readonly number[],
  count: number,
): { active: number; completed: number[] } {
  if (count === 0) return { active: -1, completed: [] };
  const valid = Number.isInteger(active) && active >= 0 && active < count;
  const done = normalized(valid ? [...completed, active] : completed, count);
  const doneSet = new Set(done);
  for (let offset = 1; offset <= count; offset++) {
    const next = ((valid ? active : -1) + offset) % count;
    if (!doneSet.has(next)) return { active: next, completed: done };
  }
  return { active: valid ? active : 0, completed: done };
}

export function reopenStep(
  active: number,
  completed: readonly number[],
  count: number,
): { active: number; completed: number[] } {
  if (count === 0) return { active: -1, completed: [] };
  const index =
    Number.isInteger(active) && active >= 0 && active < count ? active : 0;
  return {
    active: index,
    completed: normalized(completed, count).filter((value) => value !== index),
  };
}

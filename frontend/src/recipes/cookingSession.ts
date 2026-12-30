import { computed, shallowRef, watch } from "vue";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../account/useSession";
import type { CookingRecipe } from "./cookingRecipe";
import { markStepDone, reopenStep } from "./cookingProgress";
import { splitSteps } from "./steps";

type Ingredient = CookingRecipe["ingredients"][number];
type Timer = {
  step: number;
  durationMs: number;
  remainingMs: number;
  deadlineMs: number | null;
};
type Meal = {
  recipe: CookingRecipe;
  missingIds: number[] | null;
  active: number;
  completed: number[];
  paused: boolean;
  timer: Timer | null;
};

/** One active snapshot, in app memory only. Account changes and logout erase it
 * synchronously. We do not persist recipe/pantry data in browser storage or write
 * any stock merely because a recipe was prepared. */
const session = useSession();
const current = shallowRef<Meal | null>(null);
watch(
  [session.accountId, session.state, sessionRevision],
  () => {
    current.value = null;
  },
  { flush: "sync" },
);
function replace(patch: Partial<Meal>): void {
  if (current.value) current.value = { ...current.value, ...patch };
}
function timerPatch(patch: Partial<Timer>): void {
  if (current.value?.timer)
    replace({ timer: { ...current.value.timer, ...patch } });
}
function snapshot(recipe: CookingRecipe): CookingRecipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((line) => ({ ...line })),
    ...(recipe.cooking
      ? { cooking: JSON.parse(JSON.stringify(recipe.cooking)) }
      : {}),
  };
}
function fingerprint(recipe: CookingRecipe): string {
  return JSON.stringify([
    recipe.id,
    recipe.variantKind,
    recipe.cooking,
    recipe.servings,
    recipe.instructions,
    recipe.ingredients.map(({ ingredientId, quantity }) => [
      ingredientId,
      quantity,
    ]),
  ]);
}
function sameRecipe(recipe: CookingRecipe): boolean {
  return (
    !!current.value && fingerprint(current.value.recipe) === fingerprint(recipe)
  );
}
function start(
  recipe: CookingRecipe,
  missingIds: ReadonlySet<number> | null = null,
  force = false,
): "started" | "resumed" | "busy" | "unavailable" {
  if (
    session.state.value !== "signedIn" ||
    !validAccountId(session.accountId.value)
  )
    return "unavailable";
  if (sameRecipe(recipe)) {
    replace({ paused: false });
    return "resumed";
  }
  if (current.value && !force) return "busy";
  current.value = {
    recipe: snapshot(recipe),
    missingIds: missingIds ? [...missingIds] : null,
    active: 0,
    completed: [],
    paused: false,
    timer: null,
  };
  return "started";
}
function choose(index: number): void {
  const count = current.value
    ? splitSteps(current.value.recipe.instructions).length
    : 0;
  if (Number.isInteger(index) && index >= 0 && index < count)
    replace({ active: index });
}
function toggleStep(): void {
  const meal = current.value;
  if (!meal) return;
  const count = splitSteps(meal.recipe.instructions).length;
  if (!count) return;
  const result = meal.completed.includes(meal.active)
    ? reopenStep(meal.active, meal.completed, count)
    : markStepDone(meal.active, meal.completed, count);
  replace(result);
}
function remainingMs(now: number): number {
  const timer = current.value?.timer;
  if (!timer) return 0;
  return Math.max(
    0,
    timer.deadlineMs === null ? timer.remainingMs : timer.deadlineMs - now,
  );
}
function startTimer(minutes: number, now = Date.now()): void {
  if (
    !current.value ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 180
  )
    return;
  const durationMs = minutes * 60_000;
  replace({
    timer: {
      step: current.value.active,
      durationMs,
      remainingMs: durationMs,
      deadlineMs: now + durationMs,
    },
  });
}
function pauseTimer(now = Date.now()): void {
  timerPatch({ remainingMs: remainingMs(now), deadlineMs: null });
}
function resumeTimer(now = Date.now()): void {
  const timer = current.value?.timer;
  if (!timer || timer.deadlineMs !== null || timer.remainingMs <= 0) return;
  timerPatch({ deadlineMs: now + timer.remainingMs });
}
function resetTimer(): void {
  const timer = current.value?.timer;
  if (timer) timerPatch({ remainingMs: timer.durationMs, deadlineMs: null });
}
const view = computed(() => current.value);
export function useCookingSession() {
  return {
    meal: view,
    sameRecipe,
    start,
    choose,
    toggleStep,
    pause: () => replace({ paused: true }),
    resume: () => replace({ paused: false }),
    restart: () =>
      replace({ active: 0, completed: [], paused: false, timer: null }),
    finish: () => {
      current.value = null;
    },
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    clearTimer: () => replace({ timer: null }),
    remainingSeconds: (now = Date.now()) => Math.ceil(remainingMs(now) / 1000),
  };
}

/** Free-text legacy instructions provide no measured per-step allocation.
 * Exact name mentions identify useful ingredient rows, never implied amounts.
 * If matching is uncertain, show the full recipe instead. */
export function stepIngredientContext(step: string, ingredients: Ingredient[]) {
  const matching = ingredients.filter(({ name }) => {
    const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return (
      escaped.length > 0 &&
      new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(
        step,
      )
    );
  });
  return {
    matched: matching.length > 0,
    ingredients: matching.length ? matching : ingredients,
  };
}

/** The timer is always editable. Never turn ambiguous ranges into precise advice. */
export function suggestedMinutes(step: string): number | null {
  if (/\d\s*[-–—]\s*\d|\d\s+(?:to|bis)\s+\d|\d[.,]\d/i.test(step)) return null;
  const matches = [
    ...step.matchAll(/\b(\d{1,3})\s*(?:min\.?|minutes?|minuten?)\b/gi),
  ];
  if (matches.length !== 1) return null;
  const minutes = Number(matches[0]![1]);
  return minutes >= 1 && minutes <= 180 ? minutes : null;
}

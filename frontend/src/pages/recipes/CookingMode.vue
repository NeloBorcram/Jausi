<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onScopeDispose,
  ref,
  useId,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { sessionRevision } from "../../account/useSession";
import { captureSessionScope } from "../../account/sessionScope";
import AppIcon from "../../components/AppIcon.vue";
import {
  stepIngredientContext,
  suggestedMinutes,
  useCookingSession,
} from "../../recipes/cookingSession";
import { splitSteps } from "../../recipes/steps";
import AdaptiveStepHelp from "./AdaptiveStepHelp.vue";
import { detailAt } from "../../recipes/adaptiveCooking";
import { useCookingLayout } from "../../recipes/useCookingLayout";
import type { CookingRecipe } from "../../recipes/cookingRecipe";

const props = defineProps<{
  recipe: CookingRecipe;
  missingIds?: ReadonlySet<number> | null;
  compact?: boolean;
  autoStart?: boolean;
  launchInHub?: boolean;
  hub?: boolean;
  beforeStart?: () => Promise<boolean>;
}>();
const emit = defineEmits<{ pause: []; finish: [] }>();
const { t } = useI18n({ useScope: "global" });
const router = useRouter();
const uid = useId();
const cooking = useCookingSession();
const matches = computed(() => cooking.sameRecipe(props.recipe));
const meal = computed(() =>
  props.hub || matches.value ? cooking.meal.value : null,
);
const displayedRecipe = computed(() => meal.value?.recipe ?? props.recipe);
const { layout } = useCookingLayout(
  computed(() => Boolean(displayedRecipe.value.cooking?.stepDetails?.length)),
);
const displayedMissing = computed(() =>
  meal.value ? new Set(meal.value.missingIds ?? []) : props.missingIds,
);
const open = ref(props.hub === true);
const confirmReplace = ref(false);
const starting = ref(false);
let disposed = false;
const section = ref<"overview" | "ingredients" | "steps">("steps");
const tabs = ["overview", "ingredients", "steps"] as const;
const steps = computed(() => splitSteps(displayedRecipe.value.instructions));
const active = computed(() => meal.value?.active ?? 0);
const currentDetail = computed(() =>
  detailAt(displayedRecipe.value, active.value),
);
const completed = computed(() => meal.value?.completed ?? []);
const done = computed(() => new Set(completed.value));
const allDone = computed(
  () => steps.value.length > 0 && done.value.size === steps.value.length,
);
const context = computed(() =>
  stepIngredientContext(
    steps.value[active.value] ?? "",
    displayedRecipe.value.ingredients,
  ),
);
const timer = computed(() => meal.value?.timer ?? null);
const now = ref(Date.now());
const seconds = computed(() =>
  timer.value ? cooking.remainingSeconds(now.value) : 0,
);
const timeText = computed(
  () =>
    `${String(Math.floor(seconds.value / 60)).padStart(2, "0")}:${String(seconds.value % 60).padStart(2, "0")}`,
);
const minutes = ref(5);
const validMinutes = computed(
  () =>
    Number.isInteger(minutes.value) &&
    minutes.value >= 1 &&
    minutes.value <= 180,
);
let interval: ReturnType<typeof setInterval> | undefined;
watch(
  [active, steps, currentDetail],
  () => {
    minutes.value =
      currentDetail.value?.durationMinutes ??
      suggestedMinutes(steps.value[active.value] ?? "") ??
      5;
  },
  { immediate: true },
);
watch(
  () => open.value && !!timer.value && timer.value.deadlineMs !== null,
  (running) => {
    if (interval !== undefined) clearInterval(interval);
    interval = undefined;
    now.value = Date.now();
    if (running)
      interval = setInterval(() => {
        now.value = Date.now();
        if (
          cooking.remainingSeconds(now.value) === 0 &&
          interval !== undefined
        ) {
          clearInterval(interval);
          interval = undefined;
        }
      }, 1000);
  },
  { immediate: true },
);
onScopeDispose(() => {
  disposed = true;
  if (interval !== undefined) clearInterval(interval);
});
const startButton = ref<HTMLButtonElement | null>(null);
const sectionTitle = ref<HTMLHeadingElement | null>(null);

async function focusSection() {
  await nextTick();
  sectionTitle.value?.focus();
}
async function start(force = false) {
  if (starting.value) return;
  if (props.beforeStart && !force) {
    const current = captureSessionScope();
    starting.value = true;
    try {
      if (!(await props.beforeStart()) || !current() || disposed) return;
      await nextTick();
      if (!current() || disposed) return;
    } finally {
      starting.value = false;
    }
  }
  const result = cooking.start(props.recipe, props.missingIds, force);
  if (result === "busy") {
    confirmReplace.value = true;
    return;
  }
  if (result === "unavailable") return;
  confirmReplace.value = false;
  if (props.launchInHub) {
    void router.push({ name: "cooking", query: { resume: "1" } });
    return;
  }
  open.value = true;
  section.value = "steps";
  void focusSection();
}
async function close() {
  cooking.pause();
  open.value = false;
  emit("pause");
  await nextTick();
  startButton.value?.focus();
}
function navigate(tab: (typeof tabs)[number]) {
  section.value = tab;
  void focusSection();
}
function choose(index: number) {
  cooking.choose(index);
  void focusSection();
}
function jump(index: number) {
  choose(index);
  navigate("steps");
}
function toggleStep() {
  if (!meal.value) return;
  cooking.toggleStep();
  void focusSection();
}
function restart() {
  if (!meal.value) return;
  cooking.restart();
  section.value = "steps";
  void focusSection();
}
async function finish() {
  cooking.finish();
  open.value = false;
  emit("finish");
  await nextTick();
  startButton.value?.focus();
}
function startTimer() {
  if (!validMinutes.value) return;
  now.value = Date.now();
  cooking.startTimer(minutes.value, now.value);
}
function toggleTimer() {
  now.value = Date.now();
  if (timer.value?.deadlineMs !== null) cooking.pauseTimer(now.value);
  else cooking.resumeTimer(now.value);
}
// Closing/navigating preserves the active snapshot, even if a saved recipe is edited.
// A different account must not see the previous route's local state.
watch([() => props.recipe.id, sessionRevision], () => {
  if (!props.hub) open.value = false;
  confirmReplace.value = false;
});
watch(matches, (matching) => {
  if (!matching && !props.hub) open.value = false;
});
onMounted(() => {
  if (props.autoStart && !props.hub) start();
});
</script>

<template>
  <section
    class="surface cooking-mode"
    :data-cooking-layout="layout"
    :class="{
      'cooking-mode--compact': compact,
      'cooking-mode--closed': !open,
      'cooking-mode--hub': hub,
    }"
    :aria-labelledby="`${uid}-title`"
  >
    <header class="cooking-mode__header">
      <h2 :id="`${uid}-title`" :class="{ 'visually-hidden': compact && !open }">
        <AppIcon name="fork" :size="24" />{{ t("cooking.title") }}
      </h2>
      <button
        v-if="!open"
        ref="startButton"
        type="button"
        class="btn-primary"
        :aria-expanded="open"
        :disabled="starting"
        @click="start()"
      >
        {{ t(matches ? "cooking.resume" : "cooking.start") }}
      </button>
      <button v-else type="button" class="btn-secondary" @click="close">
        {{ t("cooking.pauseMeal") }}
      </button>
    </header>
    <p
      v-if="displayedRecipe.preparationReview"
      class="cooking-mode__hint"
      role="note"
    >
      {{ displayedRecipe.preparationReview }}
    </p>
    <div
      v-if="confirmReplace && !open"
      role="group"
      :aria-label="t('cooking.replaceTitle')"
      class="cooking-mode__step"
    >
      <p>
        {{
          t("cooking.replaceConfirm", {
            recipe: cooking.meal.value?.recipe.name ?? "",
          })
        }}
      </p>
      <div class="cooking-mode__actions">
        <button
          type="button"
          class="btn-secondary"
          @click="confirmReplace = false"
        >
          {{ t("cooking.keepMeal") }}
        </button>
        <button type="button" class="btn-primary" @click="start(true)">
          {{ t("cooking.replaceTitle") }}
        </button>
      </div>
    </div>
    <div v-if="open" class="cooking-mode__body">
      <div class="cooking-mode__meal-head">
        <h3>{{ displayedRecipe.name }}</h3>
        <div class="cooking-mode__metadata">
          <span v-if="displayedRecipe.servings">{{
            t("cooking.servings", { servings: displayedRecipe.servings })
          }}</span>
          <span v-if="displayedRecipe.preparationMinutes">{{
            t("cooking.minutes", {
              minutes: displayedRecipe.preparationMinutes,
            })
          }}</span>
          <span v-if="steps.length" class="cooking-mode__progress-label">{{
            t("cooking.progress", { done: done.size, total: steps.length })
          }}</span>
        </div>
        <progress
          v-if="steps.length"
          :value="done.size"
          :max="steps.length"
          :aria-label="
            t('cooking.progress', { done: done.size, total: steps.length })
          "
        />
      </div>
      <nav class="cooking-mode__tabs" :aria-label="t('cooking.sections')">
        <button
          v-for="tab in tabs"
          :key="tab"
          type="button"
          class="btn-secondary"
          :aria-pressed="section === tab"
          @click="navigate(tab)"
        >
          {{ t(`cooking.${tab}`) }}
        </button>
      </nav>
      <div
        v-if="timer"
        class="cooking-mode__timer"
        :aria-label="t('cooking.timer')"
      >
        <div>
          <small>{{ t("cooking.timerStep", { step: timer.step + 1 }) }}</small>
          <strong class="cooking-mode__time" role="timer">{{
            timeText
          }}</strong>
          <span v-if="seconds === 0" role="status">{{
            t("cooking.timerFinished")
          }}</span>
        </div>
        <div class="cooking-mode__timer-controls">
          <button
            type="button"
            class="btn-secondary"
            :disabled="seconds === 0"
            @click="toggleTimer"
          >
            {{
              t(
                timer.deadlineMs === null
                  ? "cooking.resumeTimer"
                  : "cooking.pauseTimer",
              )
            }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            @click="cooking.resetTimer()"
          >
            {{ t("cooking.resetTimer") }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            @click="cooking.clearTimer()"
          >
            {{ t("cooking.removeTimer") }}
          </button>
        </div>
      </div>
      <div class="cooking-mode__view">
        <template v-if="section === 'overview'">
          <h3 ref="sectionTitle" tabindex="-1">{{ t("cooking.overview") }}</h3>
          <p v-if="displayedRecipe.summary">{{ displayedRecipe.summary }}</p>
          <ol class="cooking-mode__overview-list">
            <li v-for="(step, index) in steps" :key="index">
              <button
                type="button"
                class="btn-secondary"
                :aria-current="index === active ? 'step' : undefined"
                @click="jump(index)"
              >
                <span class="cooking-mode__step-number"
                  >{{ index + 1
                  }}<AppIcon
                    name="check"
                    :size="16"
                    :class="{ 'cooking-mode__hidden-icon': !done.has(index) }"
                /></span>
                <span>{{ step }}</span>
              </button>
            </li>
          </ol>
          <button type="button" class="btn-primary" @click="navigate('steps')">
            {{ t("cooking.currentStep") }}
          </button>
        </template>
        <template v-else-if="section === 'ingredients'">
          <h3 ref="sectionTitle" tabindex="-1">
            {{ t("cooking.ingredients") }}
          </h3>
          <ul class="cooking-mode__ingredients">
            <li
              v-for="line in displayedRecipe.ingredients"
              :key="line.ingredientId"
            >
              <span
                >{{ line.name
                }}<small v-if="displayedMissing?.has(line.ingredientId)">{{
                  t("cooking.missing")
                }}</small></span
              >
              <strong v-if="line.quantity">{{ line.quantity }}</strong>
            </li>
          </ul>
          <button type="button" class="btn-primary" @click="navigate('steps')">
            {{ t("cooking.currentStep") }}
          </button>
        </template>
        <template v-else-if="steps.length">
          <nav
            class="cooking-mode__step-nav"
            :aria-label="t('cooking.stepNav')"
          >
            <button
              v-for="(_, index) in steps"
              :key="index"
              type="button"
              class="btn-secondary"
              :class="{ 'cooking-mode__completed': done.has(index) }"
              :aria-current="index === active ? 'step' : undefined"
              :aria-label="
                t(
                  done.has(index)
                    ? 'cooking.stepCompleted'
                    : 'cooking.stepNumber',
                  { step: index + 1 },
                )
              "
              @click="choose(index)"
            >
              {{ index + 1 }}
              <AppIcon
                name="check"
                :size="12"
                :class="{ 'cooking-mode__hidden-icon': !done.has(index) }"
              />
            </button>
          </nav>
          <article class="cooking-mode__step">
            <h3 ref="sectionTitle" tabindex="-1">
              {{ t("cooking.step", { step: active + 1, total: steps.length }) }}
            </h3>
            <p class="cooking-mode__instruction">{{ steps[active] }}</p>
            <AdaptiveStepHelp
              v-if="currentDetail"
              :detail="currentDetail"
              :layout="layout"
            />
            <details
              v-if="context.ingredients.length"
              :open="context.matched || undefined"
            >
              <summary>
                {{
                  t(
                    context.matched
                      ? "cooking.mentionedIngredients"
                      : "cooking.recipeAmounts",
                  )
                }}
              </summary>
              <p v-if="context.matched" class="cooking-mode__hint">
                {{ t("cooking.recipeAmountHint") }}
              </p>
              <ul class="cooking-mode__ingredients">
                <li
                  v-for="line in context.ingredients"
                  :key="line.ingredientId"
                >
                  <span>{{ line.name }}</span><strong v-if="line.quantity">{{
                    line.quantity
                  }}</strong>
                </li>
              </ul>
            </details>
            <details v-if="!timer" class="cooking-mode__timer-start">
              <summary>{{ t("cooking.timer") }}</summary>
              <form @submit.prevent="startTimer">
                <label :for="`${uid}-timer`">{{
                  t("cooking.timerMinutes")
                }}</label>
                <input
                  :id="`${uid}-timer`"
                  v-model.number="minutes"
                  type="number"
                  min="1"
                  max="180"
                  inputmode="numeric"
                  required
                />
                <button
                  type="submit"
                  class="btn-secondary"
                  :disabled="!validMinutes"
                >
                  {{ t("cooking.startTimer") }}
                </button>
              </form>
            </details>
            <div class="cooking-mode__actions">
              <button
                type="button"
                class="btn-secondary"
                :disabled="active === 0"
                @click="choose(active - 1)"
              >
                {{ t("cooking.previous") }}
              </button>
              <button
                v-if="done.has(active)"
                type="button"
                class="btn-secondary"
                @click="toggleStep"
              >
                {{ t("cooking.undo") }}
              </button>
              <button
                v-else
                type="button"
                class="btn-primary"
                @click="toggleStep"
              >
                {{ t("cooking.done") }}
              </button>
              <button
                type="button"
                class="btn-secondary"
                :disabled="active === steps.length - 1"
                @click="choose(active + 1)"
              >
                {{ t("cooking.next") }}
              </button>
            </div>
          </article>
          <div v-if="allDone" class="cooking-mode__completion">
            <p role="status" class="cooking-mode__congrats">
              {{ t("cooking.allDone") }}
            </p>
            <p>{{ t("cooking.finishHint") }}</p>
            <button type="button" class="btn-primary" @click="finish">
              {{ t("cooking.finish") }}
            </button>
          </div>
          <button
            v-if="done.size"
            type="button"
            class="btn-secondary cooking-mode__restart"
            @click="restart"
          >
            {{ t("cooking.restart") }}
          </button>
        </template>
        <h3 v-else ref="sectionTitle" tabindex="-1">
          {{ t("cooking.noSteps") }}
        </h3>
        <p class="cooking-mode__hint">{{ t("cooking.localOnly") }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.cooking-mode {
  padding: var(--space-3);
  margin-block: var(--space-3);
  min-width: 0;
  overflow-wrap: anywhere;
}
.cooking-mode__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.cooking-mode__header h2 {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin: 0;
  font-size: 1.125rem;
}
.cooking-mode button {
  margin: 0;
  min-height: 44px;
}
.cooking-mode__body,
.cooking-mode__view {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  min-width: 0;
}
.cooking-mode__body {
  margin-top: var(--space-3);
}
.cooking-mode__tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-1);
}
.cooking-mode__tabs button {
  padding: 8px 4px;
  font-size: 0.9rem;
}
.cooking-mode__tabs [aria-pressed="true"],
.cooking-mode__step-nav [aria-current="step"],
.cooking-mode__overview-list [aria-current="step"] {
  background: var(--violet);
  color: #fff;
}
.cooking-mode h3,
.cooking-mode p {
  margin: 0;
}
.cooking-mode__metadata {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-block: 4px 8px;
  color: var(--text-muted);
}
.cooking-mode__ingredients,
.cooking-mode__overview-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.cooking-mode__ingredients li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
  padding: 10px 0;
  border-top: 1px solid var(--border);
}
.cooking-mode__ingredients strong {
  flex: 0 0 auto;
  max-width: 50%;
  text-align: right;
}
.cooking-mode__ingredients small {
  display: block;
  font-size: 0.875rem;
  color: var(--missing-text);
}
.cooking-mode__progress-label {
  margin: 0;
  font-weight: 700;
}
.cooking-mode progress {
  width: 100%;
  accent-color: var(--violet);
}
.cooking-mode__overview-list {
  display: grid;
  gap: var(--space-1);
}
.cooking-mode__overview-list button {
  width: 100%;
  display: grid;
  grid-template-columns: 2rem 1fr;
  gap: var(--space-2);
  text-align: left;
  align-items: start;
  font-size: 0.9rem;
  line-height: 1.45;
}
.cooking-mode__step-number {
  display: inline-flex;
  gap: 2px;
  align-items: center;
  font-variant-numeric: tabular-nums;
}
.cooking-mode__step-nav {
  display: grid;
  grid-template-columns: repeat(auto-fill, 44px);
  gap: 4px;
}
.cooking-mode__step-nav button {
  position: relative;
  width: 44px;
  padding: 0 10px 0 3px;
  font-variant-numeric: tabular-nums;
}
.cooking-mode__step-nav svg {
  position: absolute;
  top: 3px;
  right: 3px;
}
.cooking-mode__hidden-icon {
  visibility: hidden;
}
.cooking-mode__step,
.cooking-mode__completion {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.cooking-mode__step h3 {
  font-size: 1rem;
  color: var(--text-muted);
}
.cooking-mode__instruction {
  font-size: clamp(1.125rem, 3.5vw, 1.5rem);
  line-height: 1.6;
}
.cooking-mode summary {
  cursor: pointer;
  min-height: 44px;
  align-content: center;
  font-weight: 700;
}
.cooking-mode__actions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
  gap: var(--space-1);
}
.cooking-mode__actions button {
  padding: 6px 4px;
  min-height: 52px;
  font-size: 0.875rem;
}
.cooking-mode__timer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  border: 1px solid var(--border);
  padding: var(--space-2);
  border-radius: 12px;
}
.cooking-mode__timer small,
.cooking-mode__timer strong {
  display: block;
}
.cooking-mode__time {
  font-size: 1.25rem;
  font-variant-numeric: tabular-nums;
}
.cooking-mode__timer-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-1);
}
.cooking-mode__timer-controls button {
  padding: 6px 4px;
  font-size: 0.875rem;
}
.cooking-mode__timer-start form {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.cooking-mode__timer-start input {
  width: 5rem;
  min-height: 44px;
}
.cooking-mode__congrats {
  font-weight: 700;
  color: var(--ok-text);
}
.cooking-mode__restart {
  justify-self: start;
}
.cooking-mode__hint {
  color: var(--text-muted);
  font-size: 0.875rem;
}
.cooking-mode--compact.cooking-mode--closed {
  padding: 0;
  border: none;
  background: transparent;
}
@media (min-width: 42rem) {
  .cooking-mode--hub {
    max-width: 48rem;
    margin-inline: auto;
  }
}
</style>

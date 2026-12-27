<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision } from "../../account/useSession";
import AppIcon from "../../components/AppIcon.vue";
import { markStepDone, reopenStep } from "../../recipes/cookingProgress";
import { splitSteps } from "../../recipes/steps";
import type { CookingRecipe } from "../../recipes/cookingRecipe";

const props = defineProps<{
  recipe: CookingRecipe;
  missingIds?: ReadonlySet<number> | null;
  compact?: boolean;
  autoStart?: boolean;
}>();
const { t } = useI18n({ useScope: "global" });
const uid = useId();
const open = ref(props.autoStart === true);
const section = ref<"overview" | "ingredients" | "steps">("steps");
const tabs = ["overview", "ingredients", "steps"] as const;
const steps = computed(() => splitSteps(props.recipe.instructions));
const active = ref(0);
const completed = ref<number[]>([]);
const done = computed(() => new Set(completed.value));
const allDone = computed(
  () => steps.value.length > 0 && done.value.size === steps.value.length,
);
const startButton = ref<HTMLButtonElement | null>(null);
const sectionTitle = ref<HTMLHeadingElement | null>(null);

async function focusSection() {
  await nextTick();
  sectionTitle.value?.focus();
}
function start() {
  open.value = true;
  section.value = "steps";
  void focusSection();
}
async function close() {
  open.value = false;
  await nextTick();
  startButton.value?.focus();
}
function navigate(tab: (typeof tabs)[number]) {
  section.value = tab;
  void focusSection();
}
function choose(index: number) {
  active.value = index;
  void focusSection();
}
function toggleStep() {
  if (!steps.value.length) return;
  const result = done.value.has(active.value)
    ? reopenStep(active.value, completed.value, steps.value.length)
    : markStepDone(active.value, completed.value, steps.value.length);
  completed.value = result.completed;
  active.value = result.active;
  void focusSection();
}
function reset() {
  active.value = 0;
  completed.value = [];
}
function restart() {
  reset();
  void focusSection();
}
// Do not carry progress to another recipe, changed instructions or another account.
// Localized catalog names alone do not invalidate the cooking session.
watch(
  [
    () => props.recipe.id,
    () => props.recipe.instructions,
    () =>
      JSON.stringify(
        props.recipe.ingredients.map(({ ingredientId, quantity }) => [
          ingredientId,
          quantity,
        ]),
      ),
    sessionRevision,
  ],
  () => {
    reset();
    open.value = false;
  },
);
</script>

<template>
  <section
    class="surface cooking-mode"
    :class="{ 'cooking-mode--compact': compact, 'cooking-mode--closed': !open }"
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
        @click="start"
      >
        {{ t("cooking.start") }}
      </button>
      <button v-else type="button" class="btn-secondary" @click="close">
        {{ t("cooking.close") }}
      </button>
    </header>
    <div v-if="open" class="cooking-mode__body">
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
      <div class="cooking-mode__view">
        <template v-if="section === 'overview'">
          <h3 ref="sectionTitle" tabindex="-1">{{ recipe.name }}</h3>
          <p v-if="recipe.summary">{{ recipe.summary }}</p>
          <div class="cooking-mode__metadata">
            <span v-if="recipe.preparationMinutes">{{
              t("cooking.minutes", { minutes: recipe.preparationMinutes })
            }}</span>
            <span v-if="recipe.servings">{{
              t("cooking.servings", { servings: recipe.servings })
            }}</span>
          </div>
          <button
            type="button"
            class="btn-secondary"
            @click="navigate('ingredients')"
          >
            {{ t("cooking.ingredients") }}
          </button>
          <button type="button" @click="navigate('steps')">
            {{ t("cooking.steps") }}
          </button>
        </template>
        <template v-else-if="section === 'ingredients'">
          <h3 ref="sectionTitle" tabindex="-1">
            {{ t("cooking.ingredients") }}
          </h3>
          <ul class="cooking-mode__ingredients">
            <li v-for="line in recipe.ingredients" :key="line.ingredientId">
              <span
                >{{ line.name }}
                <small v-if="missingIds?.has(line.ingredientId)">{{
                  t("cooking.missing")
                }}</small></span
              >
              <strong v-if="line.quantity">{{ line.quantity }}</strong>
            </li>
          </ul>
          <button type="button" @click="navigate('steps')">
            {{ t("cooking.steps") }}
          </button>
        </template>
        <template v-else-if="steps.length">
          <p role="status" class="cooking-mode__progress-label">
            {{
              t("cooking.progress", { done: done.size, total: steps.length })
            }}
          </p>
          <progress
            :value="done.size"
            :max="steps.length"
            :aria-label="
              t('cooking.progress', { done: done.size, total: steps.length })
            "
          />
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
              <AppIcon v-if="done.has(index)" name="check" :size="16" />
              {{ index + 1 }}
            </button>
          </nav>
          <article class="cooking-mode__step">
            <h3 ref="sectionTitle" tabindex="-1">
              {{ t("cooking.step", { step: active + 1, total: steps.length }) }}
            </h3>
            <p>{{ steps[active] }}</p>
            <button
              type="button"
              :class="done.has(active) ? 'btn-secondary' : 'btn-primary'"
              @click="toggleStep"
            >
              {{ t(done.has(active) ? "cooking.undo" : "cooking.done") }}
            </button>
          </article>
          <p v-if="allDone" role="status" class="cooking-mode__congrats">
            {{ t("cooking.allDone") }}
          </p>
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
.cooking-mode__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  margin-top: var(--space-3);
}
.cooking-mode__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.cooking-mode__tabs button {
  flex: 1 1 7rem;
}
.cooking-mode__tabs [aria-pressed="true"],
.cooking-mode__step-nav [aria-current="step"] {
  background: var(--violet);
  color: #fff;
}
.cooking-mode__view {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}
.cooking-mode h3 {
  margin: 0;
}
.cooking-mode__metadata {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-block-end: 4px;
}
.cooking-mode__ingredients {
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
.cooking-mode__step-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.cooking-mode__step-nav button {
  min-width: 44px;
  padding: 4px 10px;
}
.cooking-mode__completed {
  text-decoration: none;
}
.cooking-mode__step {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.cooking-mode__step p {
  margin: 0;
  font-size: 1.125rem;
  line-height: 1.65;
}
.cooking-mode__congrats {
  margin: 0;
  font-weight: 700;
  color: var(--ok-text);
}
.cooking-mode__restart {
  justify-self: start;
}
.cooking-mode__hint {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 0.875rem;
}
/* Starter cards are already framed surfaces and can remain narrow on desktop. */
.cooking-mode--compact.cooking-mode--closed {
  padding: 0;
  border: none;
  background: transparent;
}
@media (min-width: 42rem) {
  .cooking-mode:not(.cooking-mode--compact) .cooking-mode__body {
    grid-template-columns: 9.5rem minmax(0, 1fr);
  }
  .cooking-mode:not(.cooking-mode--compact) .cooking-mode__tabs {
    flex-direction: column;
    align-self: start;
  }
  .cooking-mode:not(.cooking-mode--compact) .cooking-mode__tabs button {
    flex: 0 0 auto;
  }
  .cooking-mode__view > button {
    justify-self: start;
  }
}
</style>

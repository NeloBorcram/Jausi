<script setup lang="ts">
import { computed, ref, watch, onScopeDispose } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { useExperiencePathHints } from "../../account/experiencePaths";
import { useCookingSession } from "../../recipes/cookingSession";
import { splitSteps } from "../../recipes/steps";
import AppIcon from "../../components/AppIcon.vue";
import CookingMode from "./CookingMode.vue";

const route = useRoute();
const { t } = useI18n();
const { visible } = useExperiencePathHints();
const enabled = computed(() => visible("shopping-list"));
const cooking = useCookingSession();
const { meal } = cooking;
const guiding = ref(route.query.resume === "1");
watch(
  () => route.query.resume,
  (resume) => {
    guiding.value = resume === "1";
  },
);
const finished = ref(false);
const discard = ref(false);
const steps = computed(() =>
  meal.value ? splitSteps(meal.value.recipe.instructions) : [],
);
const now = ref(Date.now());
let interval: ReturnType<typeof setInterval> | undefined;
watch(
  () =>
    enabled.value &&
    !guiding.value &&
    !!meal.value?.timer &&
    meal.value.timer.deadlineMs !== null,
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
  if (interval !== undefined) clearInterval(interval);
});
const timerText = computed(() => {
  const seconds = cooking.remainingSeconds(now.value);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
});
function resume() {
  cooking.resume();
  guiding.value = true;
  discard.value = false;
}
function stop() {
  cooking.finish();
  discard.value = false;
  guiding.value = false;
}
function finish() {
  guiding.value = false;
  finished.value = true;
}
</script>

<template>
  <div class="cooking-page">
    <h1 class="cooking-page__title">{{ t("pages.cooking.title") }}</h1>
    <p v-if="!enabled" role="status">{{ t("cooking.unavailable") }}</p>
    <template v-else>
      <CookingMode
        v-if="meal && guiding"
        :recipe="meal.recipe"
        hub
        @pause="guiding = false"
        @finish="finish"
      />
      <template v-else>
        <p class="cooking-page__intro">{{ t("cooking.hubIntro") }}</p>
        <section v-if="meal" class="surface cooking-page__card">
          <div class="cooking-page__status">
            <AppIcon name="fork" :size="20" />{{
              t(meal.paused ? "cooking.pausedMeal" : "cooking.inProgress")
            }}
          </div>
          <h2>{{ meal.recipe.name }}</h2>
          <p v-if="meal.recipe.servings">
            {{ t("cooking.servings", { servings: meal.recipe.servings }) }}
          </p>
          <progress
            v-if="steps.length"
            :value="meal.completed.length"
            :max="steps.length"
            :aria-label="
              t('cooking.progress', {
                done: meal.completed.length,
                total: steps.length,
              })
            "
          />
          <p v-if="steps.length">
            {{
              t("cooking.progress", {
                done: meal.completed.length,
                total: steps.length,
              })
            }}
          </p>
          <p v-if="steps[meal.active]" class="cooking-page__next">
            <strong>{{ t("cooking.currentStep") }}{{ ":" }}</strong>
            {{ steps[meal.active] }}
          </p>
          <p v-if="meal.timer" class="cooking-page__timer">
            {{ t("cooking.timerStep", { step: meal.timer.step + 1 }) }}
            {{ "·" }}
            {{ timerText }}
          </p>
          <button type="button" class="btn-primary" @click="resume">
            {{ t("cooking.resume") }}
          </button>
          <button
            v-if="!discard"
            type="button"
            class="btn-secondary"
            @click="discard = true"
          >
            {{ t("cooking.discard") }}
          </button>
          <div v-else class="cooking-page__discard">
            <p>{{ t("cooking.discardConfirm") }}</p>
            <button
              type="button"
              class="btn-secondary"
              @click="discard = false"
            >
              {{ t("cooking.keepMeal") }}
            </button>
            <button type="button" class="btn-primary" @click="stop">
              {{ t("cooking.discard") }}
            </button>
          </div>
        </section>
        <section
          v-if="finished"
          class="surface cooking-page__card"
          role="status"
        >
          <div class="cooking-page__status">
            <AppIcon name="check" :size="24" />{{ t("cooking.allDone") }}
          </div>
          <p>{{ t("cooking.finishHint") }}</p>
        </section>
        <section class="surface cooking-page__card">
          <h2>{{ t("cooking.newMeal") }}</h2>
          <p>{{ t("cooking.newMealHint") }}</p>
          <RouterLink
            class="btn-primary"
            :to="{ name: 'archive', query: { cook: '1' } }"
            >{{ t("cooking.browseRecipes") }}</RouterLink
          >
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.cooking-page {
  display: grid;
  gap: var(--space-3);
  max-width: 48rem;
  margin-inline: auto;
}
.cooking-page__title,
.cooking-page__intro,
.cooking-page__card h2,
.cooking-page__card p {
  margin: 0;
}
.cooking-page__intro {
  color: var(--text-muted);
}
.cooking-page__card {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: 16px;
}
.cooking-page__status {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ok-text);
  font-weight: 700;
}
.cooking-page__card progress {
  accent-color: var(--violet);
  width: 100%;
}
.cooking-page__card button,
.cooking-page__card a {
  min-height: 44px;
  margin: 0;
  text-align: center;
}
.cooking-page__next {
  overflow-wrap: anywhere;
}
.cooking-page__timer {
  font-variant-numeric: tabular-nums;
}
.cooking-page__discard {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-1);
}
.cooking-page__discard p {
  grid-column: 1 / -1;
}
</style>

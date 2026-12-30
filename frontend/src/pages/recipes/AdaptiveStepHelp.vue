<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { CookingLayout, StepDetail } from "../../recipes/adaptiveCooking";
const props = defineProps<{ detail: StepDetail; layout: CookingLayout }>();
const { t } = useI18n();
const level = ref(1);
const heatLabels = computed(() => ({
  low: t("adaptiveCooking.heatValues.low"),
  medium: t("adaptiveCooking.heatValues.medium"),
  "medium-high": t("adaptiveCooking.heatValues.medium-high"),
  high: t("adaptiveCooking.heatValues.high"),
}));
const hasDetails = computed(() =>
  Boolean(
    props.detail.details || props.detail.durationMinutes || props.detail.heat,
  ),
);
const hasBeginner = computed(() =>
  Boolean(
    props.detail.beginner ||
    props.detail.readyWhen ||
    props.detail.commonMistakes,
  ),
);
const levels = computed(() => [
  1,
  ...(hasDetails.value ? [2] : []),
  ...(hasBeginner.value ? [3] : []),
]);
const hasHelp = computed(() => levels.value.length > 1);
const expandedDetails = computed(() => level.value >= 2);
function toggleDetails() {
  level.value = expandedDetails.value ? 1 : 2;
}
watch(
  () => props.detail.stepIndex,
  () => {
    if (!levels.value.includes(level.value)) level.value = 1;
  },
);
function move(delta: number) {
  const index = levels.value.indexOf(level.value);
  const next = levels.value[index + delta];
  if (next !== undefined) level.value = next;
}
</script>
<template>
  <div v-if="hasHelp" class="adaptive-help" :data-cooking-level="level">
    <template v-if="layout === 'ACCORDION'">
      <button
        v-if="hasDetails"
        type="button"
        class="btn-secondary"
        :aria-expanded="expandedDetails"
        @click="toggleDetails"
      >
        {{ t("adaptiveCooking.details") }}
      </button>
      <button
        v-if="hasBeginner"
        type="button"
        class="btn-secondary"
        :aria-expanded="level === 3"
        @click="level = level === 3 ? (hasDetails ? 2 : 1) : 3"
      >
        {{ t("adaptiveCooking.beginner") }}
      </button>
    </template>
    <div
      v-else-if="layout === 'TABS'"
      class="adaptive-tabs"
      :aria-label="t('adaptiveCooking.levels')"
    >
      <button
        v-for="item in levels"
        :key="item"
        type="button"
        class="btn-secondary"
        :aria-pressed="level === item"
        @click="level = item"
      >
        {{
          t(
            item === 1
              ? "adaptiveCooking.compact"
              : item === 2
                ? "adaptiveCooking.details"
                : "adaptiveCooking.beginner",
          )
        }}
      </button>
    </div>
    <div v-else class="adaptive-guide">
      <button
        type="button"
        class="btn-secondary"
        :disabled="level === levels[0]"
        @click="move(-1)"
      >
        {{ t("adaptiveCooking.less") }}
      </button>
      <strong>{{
        t(
          level === 1
            ? "adaptiveCooking.compact"
            : level === 2
              ? "adaptiveCooking.details"
              : "adaptiveCooking.beginner",
        )
      }}</strong>
      <button
        type="button"
        class="btn-secondary"
        :disabled="level === levels[levels.length - 1]"
        @click="move(1)"
      >
        {{
          t(
            level === 1 && hasDetails
              ? "adaptiveCooking.details"
              : "adaptiveCooking.beginner",
          )
        }}
      </button>
    </div>
    <section v-if="expandedDetails && hasDetails" class="adaptive-detail">
      <h4>{{ t("adaptiveCooking.details") }}</h4>
      <p v-if="detail.details">{{ detail.details }}</p>
      <p v-if="detail.durationMinutes">
        {{ t("adaptiveCooking.duration", { minutes: detail.durationMinutes }) }}
      </p>
      <p v-if="detail.heat">
        {{
          t("adaptiveCooking.heat", {
            heat: heatLabels[detail.heat],
          })
        }}
      </p>
    </section>
    <section v-if="level === 3 && hasBeginner" class="adaptive-detail">
      <h4>{{ t("adaptiveCooking.beginner") }}</h4>
      <p v-if="detail.beginner">{{ detail.beginner }}</p>
      <p v-if="detail.readyWhen">
        <strong>{{ t("adaptiveCooking.readyWhen") }}</strong>
        <span>{{ detail.readyWhen }}</span>
      </p>
      <p v-if="detail.commonMistakes">
        <strong>{{ t("adaptiveCooking.commonMistakes") }}</strong>
        <span>{{ detail.commonMistakes }}</span>
      </p>
    </section>
  </div>
</template>
<style scoped>
.adaptive-help,
.adaptive-detail {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}
.adaptive-detail {
  padding: var(--space-3);
  border-inline-start: 3px solid var(--violet);
  background: var(--surface);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.adaptive-detail h4,
.adaptive-detail p {
  margin: 0;
}
.adaptive-tabs,
.adaptive-guide {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
  gap: var(--space-1);
  align-items: center;
  text-align: center;
}
.adaptive-tabs [aria-pressed="true"],
.adaptive-help [aria-expanded="true"] {
  background: var(--violet);
  color: #fff;
}
button {
  min-height: 44px;
}
</style>

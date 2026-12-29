<script setup lang="ts">
import { useI18n } from "vue-i18n";

const props = defineProps<{ modelValue: number; original: number }>();
const emit = defineEmits<{ "update:modelValue": [value: number] }>();
const { t } = useI18n();
function step(delta: number) {
  emit(
    "update:modelValue",
    Math.max(1, Math.min(99, props.modelValue + delta)),
  );
}
</script>

<template>
  <div
    class="meal-servings"
    role="group"
    :aria-label="t('recipes.meal.servings')"
  >
    <strong>{{ t("recipes.meal.servings") }}</strong>
    <div class="meal-servings__controls">
      <button
        type="button"
        class="btn-secondary"
        :disabled="modelValue <= 1"
        :aria-label="t('recipes.detail.servingsLess')"
        @click="step(-1)"
      >
        {{ "−" }}
      </button>
      <output aria-live="polite">{{ modelValue }}</output>
      <button
        type="button"
        class="btn-secondary"
        :disabled="99 <= modelValue"
        :aria-label="t('recipes.detail.servingsMore')"
        @click="step(1)"
      >
        {{ "+" }}
      </button>
      <button
        type="button"
        class="btn-secondary"
        :disabled="modelValue === original"
        @click="emit('update:modelValue', original)"
      >
        {{ t("recipes.meal.resetServings") }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.meal-servings {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1);
  margin-block: var(--space-2);
}
.meal-servings__controls {
  display: flex;
  align-items: center;
  gap: 4px;
}
.meal-servings__controls button {
  min-width: 44px;
  min-height: 44px;
  margin: 0;
  padding-inline: 8px;
}
.meal-servings__controls output {
  text-align: center;
  min-width: 2ch;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}
</style>

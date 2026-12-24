<script setup lang="ts">
import { computed, nextTick, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { starterCatalogMessages } from "../../recipes/starterCatalog";
import { guidedRecipeControls } from "../../recipes/starterGuide";

const { locale } = useI18n();
const messages = computed(() => starterCatalogMessages(locale.value));
const emit = defineEmits<{
  apply: [controls: ReturnType<typeof guidedRecipeControls>];
}>();
const id = useId();
const step = ref<0 | 1 | 2>(0);
const diet = ref("all");
const priority = ref("curated");
const startButton = ref<HTMLButtonElement | null>(null);
const question = ref<HTMLSelectElement | null>(null);

async function showStep(value: 1 | 2) {
  step.value = value;
  await nextTick();
  question.value?.focus();
}

function begin() {
  diet.value = "all";
  priority.value = "curated";
  void showStep(1);
}

async function close() {
  step.value = 0;
  await nextTick();
  startButton.value?.focus();
}

function apply() {
  emit("apply", guidedRecipeControls(diet.value, priority.value));
  void close();
}
</script>

<template>
  <div class="starter-guide">
    <button
      v-if="step === 0"
      ref="startButton"
      type="button"
      class="btn-secondary"
      @click="begin"
    >
      {{ messages.guide.start }}
    </button>
    <template v-else>
      <p>{{ messages.guide.intro }}</p>
      <template v-if="step === 1">
        <label :for="`${id}-diet`">{{ messages.guide.dietQuestion }}</label>
        <select :id="`${id}-diet`" ref="question" v-model="diet">
          <option value="all">{{ messages.guide.noPreference }}</option>
          <option value="vegetarian">{{ messages.vegetarian }}</option>
          <option value="vegan">{{ messages.vegan }}</option>
        </select>
      </template>
      <template v-else>
        <label :for="`${id}-order`">{{ messages.guide.orderQuestion }}</label>
        <select :id="`${id}-order`" ref="question" v-model="priority">
          <option value="curated">{{ messages.guide.noPreference }}</option>
          <option value="time">{{ messages.time }}</option>
          <option value="ingredients">{{ messages.ingredients }}</option>
        </select>
      </template>
      <div class="starter-guide__actions">
        <button type="button" class="btn-secondary" @click="close">
          {{ messages.guide.cancel }}
        </button>
        <button
          v-if="step === 2"
          type="button"
          class="btn-secondary"
          @click="showStep(1)"
        >
          {{ messages.guide.back }}
        </button>
        <button v-if="step === 1" type="button" @click="showStep(2)">
          {{ messages.guide.next }}
        </button>
        <button v-else type="button" @click="apply">
          {{ messages.guide.apply }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.starter-guide {
  display: grid;
  gap: var(--space-2);
  margin-block: var(--space-3);
}
.starter-guide label {
  font-weight: 600;
}
.starter-guide select {
  min-height: 44px;
  max-width: 100%;
  color: inherit;
  background: var(--surface);
  border: 1px solid currentColor;
  border-radius: 8px;
  font: inherit;
  padding: var(--space-1);
}
.starter-guide__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>

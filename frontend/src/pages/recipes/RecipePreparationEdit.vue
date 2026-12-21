<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { FieldError } from "../../api/client";
import { alertText, fieldErrorText } from "../../i18n";
import type { Failure } from "../../recipes/failure";
import type { Recipe, RecipeInput } from "../../recipes/types";
import type { SaveResult } from "../../recipes/useSectionSave";
import SectionActions from "./SectionActions.vue";

/**
 * Body of the preparation card in edit mode (#241): one text field, every non-empty line
 * becomes a numbered step. The step numbers stand at the left edge of the field.
 */
const props = defineProps<{
  recipe: Recipe;
  saving: boolean;
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
}>();
const emit = defineEmits<{ close: []; saved: []; dirty: [dirty: boolean] }>();
const { t } = useI18n();

const text = ref(props.recipe.instructions);
const errors = ref<FieldError[]>([]);
const failure = ref<Failure | null>(null);
const field = ref<HTMLTextAreaElement | null>(null);
const dirty = computed(() => text.value !== props.recipe.instructions);
watch(dirty, (value) => emit("dirty", value));
onMounted(() => field.value?.focus());

const lines = computed(() => text.value.split(/\r\n|\r|\n/));
/** The step number of each line; empty lines are no step and have none. */
const numbers = computed(() => {
  let step = 0;
  return lines.value.map((line) => (line.trim() === "" ? "" : ++step));
});

async function submit(): Promise<void> {
  errors.value = [];
  failure.value = null;
  const result = await props.save({ instructions: text.value });
  if (result.kind === "saved") {
    emit("saved");
    emit("close");
  } else if (result.kind === "fields") errors.value = result.errors;
  else if (result.kind === "failed") failure.value = result.failure;
}
</script>

<template>
  <form novalidate @submit.prevent="submit()">
    <label for="preparation-text" class="visually-hidden">{{
      t("recipes.detail.instructions")
    }}</label>
    <div class="field-frame">
      <textarea
        id="preparation-text"
        ref="field"
        v-model="text"
        wrap="soft"
        maxlength="10000"
        :aria-invalid="errors.length ? 'true' : undefined"
      ></textarea>
      <div class="gutter-bg" aria-hidden="true"></div>
      <!-- Numbers over the field; the hidden copy of each line gives a wrapped line its height. -->
      <div class="gutter" data-testid="line-numbers" aria-hidden="true">
        <div
          v-for="(number, index) in numbers"
          :key="index"
          class="line"
          :data-text="lines[index]"
        >
          <span class="number">{{ number }}</span>
        </div>
      </div>
    </div>
    <p class="hint">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 11v6M12 7v.5" />
      </svg>
      <span>{{ t("recipes.detail.preparationHint") }}</span>
    </p>
    <p
      v-for="error in errors"
      :key="error.field"
      role="alert"
      class="edit-error"
    >
      {{ fieldErrorText(error) }}
    </p>
    <p v-if="alertText(failure, 'save')" role="alert" class="edit-error">
      {{ alertText(failure, "save") }}
    </p>
    <SectionActions :saving="saving" @cancel="emit('close')" />
  </form>
</template>

<style scoped>
.field-frame {
  position: relative;
}
/* The text field lies under a copy of its text (hidden) that carries the numbers: both wrap at
   the same width, so every number stands at the first line of its step and the field never
   scrolls sideways. */
.gutter {
  position: relative;
  z-index: 1;
  min-height: calc(3 * 1.5rem + 1.125rem + 2px);
  padding: 0.5625rem 0.5rem 0.5625rem 2.625rem;
  border: 1px solid transparent;
  pointer-events: none;
}
.gutter-bg {
  position: absolute;
  z-index: 1;
  top: 1px;
  bottom: 1px;
  left: 1px;
  width: 2.125rem;
  border-right: 1px solid var(--border);
  border-radius: calc(var(--radius) - 1px) 0 0 calc(var(--radius) - 1px);
  background: #f3ecf8;
  pointer-events: none;
}
.line {
  position: relative;
  min-height: 1.5rem;
  line-height: 1.5rem;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.line::after {
  content: attr(data-text);
  visibility: hidden;
}
.number {
  position: absolute;
  top: 0;
  left: -2.625rem;
  width: 2.125rem;
  padding-right: 0.375rem;
  color: #5d4d70;
  font:
    0.875rem/1.5rem ui-monospace,
    monospace;
  text-align: right;
}
textarea {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 0.5625rem 0.5rem 0.5625rem 2.625rem;
  overflow: hidden;
  line-height: 1.5rem;
  overflow-wrap: break-word;
  white-space: pre-wrap;
  resize: none;
}
.hint {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  margin: var(--space-2) 0 0;
  color: var(--text-muted);
  font-size: 0.875rem;
}
.hint svg {
  flex: none;
  margin-top: 2px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  stroke-linecap: round;
}
.edit-error {
  margin: var(--space-2) 0 0;
}
</style>

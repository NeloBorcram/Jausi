<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { MAX_INSTRUCTIONS_LENGTH } from "../../recipes/useRecipeForm";

/**
 * Text field of the preparation, the same when creating and editing a recipe: every non-empty
 * line becomes a numbered step. The step numbers stand at the left edge of the field, which
 * grows with the text; the hint below explains the numbers.
 */
const props = defineProps<{
  id: string;
  label: string;
  placeholder?: string;
  invalid?: boolean;
  /** Id of the shown error message, if any. */
  errorId?: string;
}>();
const text = defineModel<string>({ required: true });
const { t } = useI18n();

const field = ref<HTMLTextAreaElement | null>(null);
defineExpose({ focus: () => field.value?.focus() });

const describedBy = computed(() =>
  [props.errorId, `${props.id}-hint`].filter(Boolean).join(" "),
);
const lines = computed(() => text.value.split(/\r\n|\r|\n/));
/** The step number of each line; empty lines are no step and have none. */
const numbers = computed(() => {
  let step = 0;
  return lines.value.map((line) => (line.trim() === "" ? "" : ++step));
});
</script>

<template>
  <!-- The heading of the card shows the same word; the label names the field for screen readers. -->
  <label :for="id" class="visually-hidden">{{ label }}</label>
  <div class="field-frame">
    <textarea
      :id="id"
      ref="field"
      v-model="text"
      wrap="soft"
      :maxlength="MAX_INSTRUCTIONS_LENGTH"
      :placeholder="placeholder"
      :aria-invalid="invalid ? 'true' : undefined"
      :aria-describedby="describedBy"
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
  <!-- Error messages: directly below the field, above the hint. -->
  <slot />
  <p :id="`${id}-hint`" class="hint">
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 11v6M12 7v.5" />
    </svg>
    <span>{{ t("recipes.detail.preparationHint") }}</span>
  </p>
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
  min-height: calc(6 * 1.5rem + 1.125rem + 2px);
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
</style>

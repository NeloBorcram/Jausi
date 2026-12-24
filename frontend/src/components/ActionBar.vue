<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, type RouteLocationRaw } from "vue-router";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{
  modelValue: string;
  placeholder: string;
  actionLabel: string;
  actionPopup?: "dialog";
  variant: "pantry" | "recipes";
  shortLabel?: string;
  longLabel?: string;
  /** Name of the clear button; it shows only while the field has text. */
  clearLabel?: string;
  /** The action leads to another page: the button is then a link. */
  to?: RouteLocationRaw;
  /** Soft button like the tiles of the list, while there is nothing to confirm yet. */
  quiet?: boolean;
}>();
// The visible text must be part of the accessible name (WCAG 2.5.3): "Neu" alone would not be.
const actionName = computed(() =>
  props.variant === "recipes" && props.shortLabel
    ? `${props.shortLabel}, ${props.actionLabel}`
    : props.actionLabel,
);
const emit = defineEmits<{
  "update:modelValue": [value: string];
  action: [];
}>();

function onInput(event: Event): void {
  emit("update:modelValue", (event.target as HTMLInputElement).value);
}
</script>

<template>
  <div class="action-bar" :class="`action-bar--${variant}`">
    <span class="action-bar__icon"><AppIcon name="search" :size="22" /></span>
    <slot name="field">
      <input
        class="action-bar__input"
        type="search"
        :value="modelValue"
        :placeholder="placeholder"
        :aria-label="placeholder"
        @input="onInput"
        @keydown.enter.prevent="emit('action')"
      />
    </slot>
    <button
      v-if="clearLabel && modelValue"
      type="button"
      class="action-bar__clear"
      :aria-label="clearLabel"
      @click="emit('update:modelValue', '')"
    >
      <AppIcon name="x" :size="20" />
    </button>
    <component
      :is="to ? RouterLink : 'button'"
      v-bind="to ? { to } : { type: 'button' }"
      class="action-bar__button"
      :class="{
        'action-bar__button--round': variant === 'pantry',
        'action-bar__button--quiet': quiet,
      }"
      :aria-label="actionName"
      :aria-haspopup="actionPopup"
      @click="!to && emit('action')"
    >
      <AppIcon name="plus" :size="20" :stroke-width="2.6" />
      <template v-if="variant === 'recipes'">
        <span class="action-bar__label action-bar__label--short">{{
          shortLabel
        }}</span>
        <span class="action-bar__label action-bar__label--long">{{
          longLabel
        }}</span>
      </template>
    </component>
  </div>
</template>

<style scoped>
.action-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 60px;
  padding: 6px 6px 6px 16px;
  border: 1.5px solid #7a6f82;
  border-radius: 999px;
  background: #fff;
  /* prettier-ignore */
  box-shadow: 0 2px 10px rgba(107,76,154,.14);
}
.action-bar:focus-within {
  outline: 3px solid #6b4c9a;
  outline-offset: 2px;
}
.action-bar__icon {
  display: inline-flex;
  flex: none;
}
.action-bar--pantry .action-bar__icon {
  color: #3f6b12;
}
.action-bar--recipes .action-bar__icon {
  color: #6b4c9a;
}
.action-bar input.action-bar__input {
  appearance: none;
  display: block;
  width: auto;
  flex: 1;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  outline: none;
  background: transparent;
  font-size: 16px;
}
.action-bar input.action-bar__input::-webkit-search-cancel-button {
  appearance: none;
}
.action-bar input.action-bar__input::placeholder {
  color: #6b6072;
  opacity: 1;
}
.action-bar__clear {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 12px;
  background: #f1e9f7;
  color: #4a3270;
  cursor: pointer;
}
.action-bar__button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 48px;
  min-height: 48px;
  margin: 0;
  padding: 0 18px;
  border: none;
  border-radius: 999px;
  background-color: #6b4c9a;
  background-image: linear-gradient(135deg, #6b4c9a, #4a3270);
  color: #fff;
  font: inherit;
  font-weight: 800;
  text-decoration: none;
  cursor: pointer;
}
.action-bar__button:hover:not(:disabled) {
  background-color: #4a3270;
  background-image: none;
}
.action-bar__button--round {
  width: 48px;
  padding: 0;
}
.action-bar__button--quiet,
.action-bar__button--quiet:hover:not(:disabled) {
  border: 1px solid #d9c8ec;
  background: #f1e9f7;
  color: #6b4c9a;
}
.action-bar__label--long {
  display: none;
}
@media (min-width: 480px) {
  .action-bar__label--short {
    display: none;
  }
  .action-bar__label--long {
    display: inline;
  }
}
@media (max-width: 339.98px) {
  .action-bar__label {
    display: none;
  }
  .action-bar__button {
    width: 48px;
    padding: 0;
  }
}
</style>

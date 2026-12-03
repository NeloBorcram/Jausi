<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { errorText } from "../i18n";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

/**
 * Input with ingredient suggestions (US-13), following the WAI-ARIA combobox pattern:
 * arrow keys move through the suggestions, Enter takes one over, Escape closes the list.
 * Source: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
 */
const emit = defineEmits<{ select: [ingredient: Ingredient] }>();
const { t } = useI18n();
const {
  query,
  suggestions,
  notInCatalog,
  failure,
  update,
  cancel,
  select,
  confirm,
} = useIngredientSuggestions({
  onSelect: (ingredient) => emit("select", ingredient),
});
onBeforeUnmount(cancel);

const id = useId();
const listId = `${id}-suggestions`;
const active = ref(-1);
const expanded = computed(() => suggestions.value.length > 0);

watch(suggestions, () => {
  active.value = -1;
});

function optionId(ingredient: Ingredient): string {
  return `${id}-option-${ingredient.id}`;
}

const activeOption = computed(() => {
  const ingredient = suggestions.value[active.value];
  return ingredient ? optionId(ingredient) : undefined;
});

function onInput(event: Event): void {
  void update((event.target as HTMLInputElement).value);
}

function move(step: number): void {
  const count = suggestions.value.length;
  if (count === 0) return;
  active.value = (active.value + step + count) % count;
}

function onEnter(): void {
  const ingredient = suggestions.value[active.value];
  if (ingredient) select(ingredient);
  else confirm();
}
</script>

<template>
  <div class="ingredient-input">
    <label :for="id">{{ t("ingredients.label") }}</label>
    <input
      :id="id"
      :value="query"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-expanded="expanded"
      :aria-controls="expanded ? listId : undefined"
      :aria-activedescendant="activeOption"
      @input="onInput"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="onEnter()"
      @keydown.esc="active = -1"
    />
    <ul
      v-if="expanded"
      :id="listId"
      role="listbox"
      :aria-labelledby="id"
      class="ingredient-suggestions"
    >
      <li
        v-for="(ingredient, index) in suggestions"
        :id="optionId(ingredient)"
        :key="ingredient.id"
        role="option"
        :aria-selected="index === active"
        :class="{ active: index === active }"
        @mousedown.prevent
        @click="select(ingredient)"
      >
        {{ ingredient.name }}
      </li>
    </ul>
    <p role="status" class="ingredient-hint">
      <template v-if="notInCatalog">{{
        t("ingredients.notInCatalog")
      }}</template>
    </p>
    <p v-if="failure" role="alert">{{ errorText(failure) }}</p>
  </div>
</template>

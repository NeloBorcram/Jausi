<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { alertText } from "../i18n";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

/**
 * Input with ingredient suggestions (US-13), following the WAI-ARIA combobox pattern:
 * arrow keys move through the suggestions, Enter takes one over, Escape closes the list.
 * Source: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
 */
const props = defineProps<{
  placeholder?: string;
  /**
   * Returns the (translated) reason when the ingredient cannot be added, e.g. "already there".
   * It is announced instead of "added"; the chosen ingredient is emitted either way.
   */
  refusal?: (ingredient: Ingredient) => string | undefined;
  /**
   * Saves the chosen ingredient and resolves to true when that worked. Without it, choosing is
   * local and counts as done at once; with it, "added" is announced only after a successful save.
   */
  save?: (ingredient: Ingredient) => Promise<boolean>;
}>();
const emit = defineEmits<{ select: [ingredient: Ingredient] }>();
const { t } = useI18n();
/** Chosen but not saved: it stays in the field, and Enter tries it again. */
const unsaved = ref<Ingredient | null>(null);
/** Announcement after choosing, read out by screen readers (role=status). */
const message = ref("");
const {
  query,
  suggestions,
  active,
  notInCatalog,
  failure,
  update,
  move,
  close,
  cancel,
  select,
  confirm,
} = useIngredientSuggestions({
  onSelect: async (ingredient) => {
    const refused = props.refusal?.(ingredient);
    const added = t("ingredients.added", { name: ingredient.name });
    if (props.save === undefined) {
      message.value = refused ?? added;
      emit("select", ingredient);
      return;
    }
    message.value = refused ?? "";
    unsaved.value = null;
    const saved = await props.save(ingredient);
    if (!saved && query.value === "") {
      query.value = ingredient.name;
      unsaved.value = ingredient;
    }
    if (saved && refused === undefined) message.value = added;
  },
});
onBeforeUnmount(cancel);

const field = ref<HTMLInputElement | null>(null);
defineExpose({
  focus: () => field.value?.focus(),
  /** Drops the last announcement once the page has changed what it was about. */
  clearMessage: () => (message.value = ""),
});

const id = useId();
const listId = `${id}-suggestions`;
const expanded = computed(() => suggestions.value.length > 0);

function optionId(ingredient: Ingredient): string {
  return `${id}-option-${ingredient.id}`;
}

function enter(): void {
  const kept = unsaved.value;
  if (kept && query.value === kept.name) select(kept);
  else confirm();
}

const activeOption = computed(() => {
  const ingredient = suggestions.value[active.value];
  return ingredient ? optionId(ingredient) : undefined;
});

function onInput(event: Event): void {
  message.value = "";
  void update((event.target as HTMLInputElement).value);
}
</script>

<template>
  <div class="ingredient-input">
    <label :for="id">{{ t("ingredients.label") }}</label>
    <input
      :id="id"
      ref="field"
      :value="query"
      type="text"
      role="combobox"
      autocomplete="off"
      :placeholder="props.placeholder"
      aria-autocomplete="list"
      :aria-expanded="expanded"
      :aria-controls="expanded ? listId : undefined"
      :aria-activedescendant="activeOption"
      @input="onInput"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter.prevent="enter()"
      @keydown.esc="close()"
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
      <template v-else>{{ message }}</template>
    </p>
    <p v-if="alertText(failure)" role="alert">{{ alertText(failure) }}</p>
  </div>
</template>

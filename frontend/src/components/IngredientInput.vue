<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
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
  /**
   * Returns the (translated) error for text that was not taken over, see flagUnchosen.
   * unknown: the catalog has no suggestion for it.
   */
  unchosenError?: (text: string, unknown: boolean) => string;
  /** Id of an error message of the page about this field; marks the field as invalid. */
  errorMessageId?: string;
  /** The page shows the status and the load error itself, from the exposed values. */
  messagesOutside?: boolean;
}>();
const emit = defineEmits<{ select: [ingredient: Ingredient] }>();
const { t, locale } = useI18n();
/** Chosen but not saved: it stays in the field, and Enter tries it again. */
const unsaved = ref<Ingredient | null>(null);
/** Announcement after choosing, read out by screen readers (role=status). */
const message = ref("");
/** true while the message says that the ingredient was added. */
const done = ref(false);
// The message is finished text; after a language switch it would stay in the old language.
watch(locale, () => (message.value = ""));
/** true after saving was refused because of text that was not taken over (issue #95). */
const unchosen = ref(false);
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
    unchosen.value = false;
    done.value = false;
    const refused = props.refusal?.(ingredient);
    const added = t("ingredients.added", { name: ingredient.name });
    if (props.save === undefined) {
      message.value = refused ?? added;
      done.value = refused === undefined;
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
    if (saved && refused === undefined) {
      message.value = added;
      done.value = true;
    }
  },
});
onBeforeUnmount(cancel);

/** The one line of status below the field: not in the catalog, else the last announcement. */
const status = computed(() =>
  notInCatalog.value && !unchosen.value
    ? { text: t("ingredients.notInCatalog"), done: false }
    : { text: message.value, done: done.value && message.value !== "" },
);

const field = ref<HTMLInputElement | null>(null);
defineExpose({
  focus: () => field.value?.focus(),
  /** true, with an error at the field, when it holds text that was not taken over. */
  flagUnchosen: () => (unchosen.value = query.value.trim() !== ""),
  /** true while that error shows. */
  unchosen,
  /** true while the field says that its text is not in the catalog. */
  notInCatalog,
  /** Status line and load error, for a page that shows them itself (messagesOutside). */
  status,
  failure,
  /** true while the field holds text. */
  hasText: computed(() => query.value.trim() !== ""),
  /** Drops the last announcement once the page has changed what it was about. */
  clearMessage: () => (message.value = ""),
  /** Same as Enter: takes the highlighted suggestion (or retries the unsaved one). */
  submit: () => enter(),
  /** For a button beside the field: without text there is nothing to take, so typing starts. */
  submitOrFocus: () =>
    query.value.trim() === "" ? field.value?.focus() : enter(),
});

const id = useId();
const listId = `${id}-suggestions`;
const errorId = `${id}-error`;
const expanded = computed(() => suggestions.value.length > 0);

function optionId(ingredient: Ingredient): string {
  return `${id}-option-${ingredient.id}`;
}

/**
 * Rest of the name for screen readers ("Topfen" + ", auch Quark"): the option then reads
 * "Topfen, auch Quark", and the dot of the visible hint is not read out.
 */
function hiddenName(ingredient: Ingredient): string {
  return t("ingredients.alsoKnownAs", { synonym: ingredient.matchedSynonym });
}

/** Visible hint beside the catalog name, e.g. "· Quark" (#197). */
function hasHint(ingredient: Ingredient): boolean {
  return Boolean(ingredient.matchedSynonym);
}

function hintText(ingredient: Ingredient): string {
  return `· ${ingredient.matchedSynonym}`;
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

const listbox = ref<HTMLUListElement | null>(null);

// A new list starts at the top, not where the previous one was scrolled to, and is
// scrolled into view, e.g. above an on-screen keyboard.
watch(
  suggestions,
  () => {
    listbox.value?.scrollTo?.(0, 0);
    listbox.value?.scrollIntoView?.({ block: "nearest" });
  },
  { flush: "post" },
);

/** Arrow keys: move the active suggestion and keep it visible (not on mouse hover). */
async function arrow(step: number): Promise<void> {
  move(step);
  await nextTick();
  if (activeOption.value) {
    document
      .getElementById(activeOption.value)
      ?.scrollIntoView?.({ block: "nearest" });
  }
}

function onInput(event: Event): void {
  // Edited text is a new choice: Enter takes the highlighted suggestion again.
  unsaved.value = null;
  message.value = "";
  const text = (event.target as HTMLInputElement).value;
  if (text.trim() === "") unchosen.value = false;
  void update(text);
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
      :aria-invalid="unchosen || props.errorMessageId ? 'true' : undefined"
      :aria-describedby="unchosen ? errorId : props.errorMessageId"
      @input="onInput"
      @keydown.down.prevent="arrow(1)"
      @keydown.up.prevent="arrow(-1)"
      @keydown.enter.prevent="enter()"
      @keydown.esc="close()"
    />
    <ul
      v-if="expanded"
      :id="listId"
      ref="listbox"
      role="listbox"
      :aria-labelledby="id"
      class="ingredient-suggestions"
    >
      <!-- prettier-ignore -->
      <li
        v-for="(ingredient, index) in suggestions"
        :id="optionId(ingredient)"
        :key="ingredient.id"
        role="option"
        :aria-selected="index === active"
        :class="{ active: index === active }"
        @mousedown.prevent
        @mousemove="active = index"
        @click="select(ingredient)"
      >
        {{ ingredient.name }}<span v-if="hasHint(ingredient)" class="synonym-name-rest">{{ hiddenName(ingredient) }}</span>{{ " " }}<span v-if="hasHint(ingredient)" class="synonym-hint" aria-hidden="true">{{ hintText(ingredient) }}</span>
      </li>
    </ul>
    <p v-if="unchosen" :id="errorId" role="alert">
      {{ props.unchosenError?.(query.trim(), notInCatalog) }}
    </p>
    <template v-if="!messagesOutside">
      <p role="status" class="ingredient-hint">{{ status.text }}</p>
      <p v-if="alertText(failure)" role="alert">{{ alertText(failure) }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import IngredientInput from "../../components/IngredientInput.vue";
import TrashIcon from "../../components/TrashIcon.vue";
import kaesi from "../../assets/kaesi.webp";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import {
  MAX_INGREDIENTS,
  MAX_QUANTITY_LENGTH,
  type RecipeForm,
} from "../../recipes/useRecipeForm";

/**
 * Ingredient group of the recipe form (create and edit): search field plus one compact row
 * per ingredient with name, quantity and a remove button. The legend is the H2 of the card,
 * so the group and the card share one visible name.
 */
const props = defineProps<{
  form: RecipeForm;
  /** Id of the card heading, which is also the legend of this group. */
  headingId?: string;
}>();
const { t } = useI18n();

const ingredientInput = ref<InstanceType<typeof IngredientInput> | null>(null);
defineExpose({
  focus: () => ingredientInput.value?.focus(),
  flagUnchosen: () => ingredientInput.value?.flagUnchosen() ?? false,
});

/**
 * Field error of the last save; unchosen text has its own message, and so does text that is
 * not in the catalog, never both.
 */
const groupError = computed(() =>
  ingredientInput.value?.unchosen || ingredientInput.value?.notInCatalog
    ? undefined
    : props.form.errorFor("ingredients"),
);

/** Message shown instead of "added" when the ingredient cannot be added. */
function refusal(ingredient: Ingredient): string | undefined {
  const lines = props.form.lines.value;
  if (lines.some((line) => line.ingredientId === ingredient.id)) {
    return t("recipes.form.duplicateIngredient", { name: ingredient.name });
  }
  if (lines.length >= MAX_INGREDIENTS) {
    return t("recipes.form.ingredientLimit", { max: MAX_INGREDIENTS });
  }
  return undefined;
}

/** Field error for typed text that was not taken over; a listed name in its catalog spelling. */
function unchosenError(text: string, unknown: boolean): string {
  const name = text.toLocaleLowerCase();
  const listed = props.form.lines.value.find(
    (line) => line.name.toLocaleLowerCase() === name,
  );
  const missing = unknown ? "recipes.form.unknown" : "recipes.form.unchosen";
  return t("errors.fieldMessage", {
    field: t("errors.field.ingredients"),
    reason: listed
      ? t("recipes.form.alreadyListed", { name: listed.name })
      : t(missing, { text }),
  });
}

const rows = ref<HTMLUListElement | null>(null);

/**
 * true when the suggestions would end below the window: they open above the field instead,
 * so neither the list nor the page has to scroll while typing.
 */
const above = ref(false);
function placeSuggestions(event: Event): void {
  const field = event.target as HTMLElement;
  const list = field.parentElement?.querySelector(".ingredient-suggestions");
  // The list's maximum height from the stylesheet, or its height once it is open.
  const height =
    list?.getBoundingClientRect().height ||
    Math.min(window.innerHeight * 0.45, window.innerHeight < 600 ? 120 : 260);
  const box = field.getBoundingClientRect();
  // The page keeps room for the bottom navigation and the sticky header (scroll-padding).
  const page = getComputedStyle(document.documentElement);
  const bottom =
    window.innerHeight - (parseFloat(page.scrollPaddingBottom) || 0);
  const top = parseFloat(page.scrollPaddingTop) || 0;
  above.value = box.bottom + height + 8 > bottom && box.top - height - 8 > top;
}

/** Keeps the keyboard position after a row disappears: the next row, else the previous. */
async function removeAndFocus(ingredientId: number): Promise<void> {
  const index = props.form.lines.value.findIndex(
    (line) => line.ingredientId === ingredientId,
  );
  props.form.removeIngredient(ingredientId);
  await nextTick();
  // The next row now sits at the removed one's index; after the last row that is the previous one.
  const buttons = rows.value?.querySelectorAll<HTMLElement>(
    ".recipe-ingredient-remove",
  );
  const button = buttons?.[Math.min(index, buttons.length - 1)];
  if (button) button.focus();
  else ingredientInput.value?.focus();
}

function onQuantity(ingredientId: number, event: Event): void {
  props.form.setQuantity(
    ingredientId,
    (event.target as HTMLInputElement).value,
  );
}
</script>

<template>
  <fieldset class="recipe-ingredients">
    <legend>
      <h2 :id="headingId" class="recipe-card-title">
        <span class="recipe-card-number" aria-hidden="true">{{ 2 }}</span>
        <span class="recipe-card-label">{{
          t("recipes.form.ingredients")
        }}</span>
      </h2>
    </legend>
    <IngredientInput
      ref="ingredientInput"
      class="recipe-ingredients-search"
      :class="{ 'recipe-ingredients-search--above': above }"
      :placeholder="t('recipes.form.searchPlaceholder')"
      :refusal="refusal"
      :unchosen-error="unchosenError"
      :error-message-id="groupError ? 'recipe-ingredients-error' : undefined"
      @input="placeSuggestions"
      @select="form.addIngredient"
    />
    <p v-if="groupError" id="recipe-ingredients-error" role="alert">
      {{ groupError }}
    </p>
    <div v-if="form.lines.value.length === 0" class="recipe-ingredients-empty">
      <img :src="kaesi" alt="" width="72" height="72" />
      <p>{{ t("recipes.form.noIngredients") }}</p>
    </div>
    <ul v-else ref="rows" class="recipe-ingredient-lines">
      <li
        v-for="line in form.lines.value"
        :key="line.ingredientId"
        class="recipe-ingredient-line"
      >
        <span class="recipe-ingredient-name">{{ line.name }}</span>
        <label :for="`quantity-${line.ingredientId}`" class="visually-hidden">{{
          t("recipes.form.quantityFor", { name: line.name })
        }}</label>
        <!-- Together, so the remove button never wraps to a line of its own. -->
        <span class="recipe-ingredient-controls">
          <input
            :id="`quantity-${line.ingredientId}`"
            type="text"
            :maxlength="MAX_QUANTITY_LENGTH"
            class="recipe-ingredient-quantity"
            :placeholder="t('recipes.form.quantityPlaceholder')"
            :value="line.quantity"
            @input="onQuantity(line.ingredientId, $event)"
            @keydown.enter.prevent
          />
          <button
            type="button"
            class="recipe-ingredient-remove"
            :aria-label="t('recipes.form.remove', { name: line.name })"
            @click="removeAndFocus(line.ingredientId)"
          >
            <TrashIcon />
          </button>
        </span>
      </li>
    </ul>
  </fieldset>
</template>

<style scoped>
/* The card is the frame: the fieldset only groups, its legend is the card heading. */
.recipe-ingredients {
  /* A fieldset is otherwise as wide as its widest unshrunk content. */
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
}
.recipe-ingredients legend {
  width: 100%;
  padding: 0;
}
/* The search field is named by its label for screen readers; sighted users see the heading
   and the placeholder. */
.recipe-ingredients-search :deep(label) {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* The suggestions lie over the content below instead of pushing it down. */
.recipe-ingredients-search {
  position: relative;
}
.recipe-ingredients-search :deep(.ingredient-suggestions) {
  position: absolute;
  top: calc(100% + var(--space-1));
  right: 0;
  left: 0;
  z-index: var(--z-sticky);
  box-shadow: var(--shadow-card);
}
.recipe-ingredients-search--above :deep(.ingredient-suggestions) {
  top: auto;
  bottom: calc(100% + var(--space-1));
}
/* The status line below the search only takes room while it says something. */
.recipe-ingredients-search :deep(.ingredient-hint) {
  margin: 0;
}
#recipe-ingredients-error {
  margin: var(--space-1) 0 0;
}
.recipe-ingredients-empty {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-3);
  color: var(--text-muted);
}
.recipe-ingredients-empty img {
  flex: none;
  width: 72px;
  height: 72px;
}
/* With large text the sentence moves below Käsi instead of widening the card. */
.recipe-ingredients-empty p {
  flex: 1 1 8rem;
  min-width: 0;
  margin: 0;
}
.recipe-ingredient-lines {
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}
/* Name on the left, quantity and remove on the right in its first line; a long name wraps. */
.recipe-ingredient-line {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--border);
  list-style: none;
}
/* The hidden quantity label sits at the top edge of its row, above the field. */
.recipe-ingredient-line .visually-hidden {
  top: 0;
  left: 0;
}
/* At least 6em: with large text, quantity and remove move to a second line instead of
   squeezing the name into one word per line. */
.recipe-ingredient-name {
  flex: 1 1 6em;
  min-width: 0;
  /* Centred on the 44 px controls while it fits one line. */
  padding: 10px 0;
  overflow-wrap: break-word;
}
.recipe-ingredient-controls {
  display: flex;
  flex: none;
  margin-left: auto;
  align-items: center;
  gap: var(--space-1);
}
.recipe-ingredient-line .recipe-ingredient-quantity {
  width: 96px;
  margin: 0;
}
.recipe-ingredient-remove {
  display: inline-flex;
  flex: 0 0 44px;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border-color: var(--border-strong);
}
</style>

<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import IngredientInput from "../../components/IngredientInput.vue";
import TrashIcon from "../../components/TrashIcon.vue";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import { MAX_INGREDIENTS, type RecipeForm } from "../../recipes/useRecipeForm";

/**
 * Ingredient group of the recipe form (create and edit): search field plus one compact row
 * per ingredient with name, quantity and a remove button.
 */
const props = defineProps<{ form: RecipeForm }>();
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
    <legend>{{ t("recipes.form.ingredients") }}</legend>
    <IngredientInput
      ref="ingredientInput"
      class="recipe-ingredients-search"
      :placeholder="t('recipes.form.searchPlaceholder')"
      :refusal="refusal"
      :unchosen-error="unchosenError"
      :error-message-id="groupError ? 'recipe-ingredients-error' : undefined"
      @select="form.addIngredient"
    />
    <p v-if="form.lines.value.length === 0" class="recipe-ingredients-empty">
      {{ t("recipes.form.noIngredients") }}
    </p>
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
            maxlength="50"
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
    <p v-if="groupError" id="recipe-ingredients-error" role="alert">
      {{ groupError }}
    </p>
  </fieldset>
</template>

<style scoped>
/* A light group: the legend reads like the other field labels, no frame around it. */
.recipe-ingredients {
  /* A fieldset is otherwise as wide as its widest unshrunk content. */
  min-width: 0;
  margin: 0 0 var(--space-3);
  padding: 0;
  border: 0;
  border-radius: 0;
}
.recipe-ingredients legend {
  margin-bottom: var(--space-1);
  padding: 0;
  font-weight: 600;
}
/* The search field is named by its label for screen readers; sighted users see the legend
   and the placeholder. */
.recipe-ingredients-search :deep(label),
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.recipe-ingredients-empty {
  color: var(--text-muted);
}
.recipe-ingredient-lines {
  margin: 0 0 var(--space-3);
  padding: 0;
  list-style: none;
}
.recipe-ingredient-line {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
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
/* Quantity and remove button move below before the name is broken within a word. */
.recipe-ingredient-name {
  flex: 1 1 6rem;
  max-width: 100%;
  overflow-wrap: break-word;
}
.recipe-ingredient-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
  margin-left: auto;
}
.recipe-ingredient-line .recipe-ingredient-quantity {
  flex: 0 1 8rem;
  width: 8rem;
  min-width: 0;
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

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import QuickRecipeIngredients from "./QuickRecipeIngredients.vue";
import IngredientInput from "../../components/IngredientInput.vue";
import AppIcon from "../../components/AppIcon.vue";
import kaesi from "../../assets/kaesi.webp";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import {
  MAX_QUANTITY_LENGTH,
  joinQuantity,
  splitQuantity,
} from "../../recipes/quantity";
import { MAX_INGREDIENTS, type RecipeForm } from "../../recipes/useRecipeForm";
import IngredientCardList, { type CardRow } from "./IngredientCardList.vue";

/**
 * Ingredient group of the recipe form (create and edit): search field plus one small card
 * per ingredient (IngredientCard) with name, amount, unit and a remove button. The legend is the H2 of the card,
 * so the group and the card share one visible name.
 */
const props = defineProps<{
  form: RecipeForm;
  /** Id of the card heading, which is also the legend of this group. */
  headingId?: string;
  /** Create form: icon tile before the title instead of a number. */
  tile?: boolean;
}>();
const { t } = useI18n();

const ingredientInput = ref<InstanceType<typeof IngredientInput> | null>(null);
defineExpose({
  focus: () => ingredientInput.value?.focus(),
  /** true when the form must not be saved yet: unchosen search text or a too long quantity. */
  flagUnchosen: () =>
    (ingredientInput.value?.flagUnchosen() ?? false) ||
    tooLong.value.length > 0,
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

const cards = ref<InstanceType<typeof IngredientCardList> | null>(null);
const compactIds = ref(new Set<number>());
const selectedIds = computed(() =>
  props.form.lines.value.map(({ ingredientId }) => ingredientId),
);
function quickAdd(ingredient: Ingredient) {
  if (writesBlocked.value || props.form.saving.value || refusal(ingredient))
    return;
  compactIds.value.add(ingredient.id);
  props.form.addIngredient(ingredient);
}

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

/**
 * The form holds one quantity text per line; the cards show it as amount and unit. The two
 * parts are kept here, so typing a unit into an empty line stays in the unit field.
 */
const parts = ref(new Map<number, { amount: string; unit: string }>());
watch(
  () => props.form.lines.value.map((line) => line.ingredientId),
  () => {
    for (const line of props.form.lines.value) {
      if (!parts.value.has(line.ingredientId)) {
        parts.value.set(line.ingredientId, splitQuantity(line.quantity));
      }
    }
  },
  { immediate: true },
);
const rows = computed<CardRow[]>(() =>
  props.form.lines.value.map((line) => ({
    ingredientId: line.ingredientId,
    name: line.name,
    ...(parts.value.get(line.ingredientId) ?? { amount: "", unit: "" }),
  })),
);
const tooLong = computed(() =>
  rows.value
    .filter(
      (row) =>
        (joinQuantity(row.amount, row.unit) ?? "").length > MAX_QUANTITY_LENGTH,
    )
    .map((row) => row.name),
);

function changeAmount(id: number, value: string): void {
  change(id, "amount", value);
}
function changeUnit(id: number, value: string): void {
  change(id, "unit", value);
}
function change(ingredientId: number, field: "amount" | "unit", value: string) {
  const current = parts.value.get(ingredientId) ?? { amount: "", unit: "" };
  const next = { ...current, [field]: value };
  parts.value.set(ingredientId, next);
  props.form.setQuantity(
    ingredientId,
    joinQuantity(next.amount, next.unit) ?? "",
  );
}

/** Keeps the keyboard position after a card disappears: the next card, else the previous. */
function removeQuick(ingredientId: number): void {
  if (writesBlocked.value || props.form.saving.value) return;
  props.form.removeIngredient(ingredientId);
  parts.value.delete(ingredientId);
  compactIds.value.delete(ingredientId);
}

async function removeAndFocus(ingredientId: number): Promise<void> {
  const index = props.form.lines.value.findIndex(
    (line) => line.ingredientId === ingredientId,
  );
  removeQuick(ingredientId);
  await nextTick();
  if (!cards.value?.focusRemove(index)) ingredientInput.value?.focus();
}
</script>

<template>
  <fieldset class="recipe-ingredients">
    <legend>
      <h2 :id="headingId" class="recipe-card-title">
        <span v-if="tile" class="recipe-card-tile" aria-hidden="true">
          <AppIcon name="basket" :size="24" />
        </span>
        <span v-else class="recipe-card-number" aria-hidden="true">{{
          2
        }}</span>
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
    <!-- A draft whose session needs recovery must not use another account's pantry. -->
    <QuickRecipeIngredients
      v-if="form.sessionProblem.value === null"
      :selected-ids="selectedIds"
      :disabled="writesBlocked || form.saving.value"
      :max-reached="MAX_INGREDIENTS <= selectedIds.length"
      @select="quickAdd"
      @remove="removeQuick"
    />
    <p v-if="groupError" id="recipe-ingredients-error" role="alert">
      {{ groupError }}
    </p>
    <div v-if="form.lines.value.length === 0" class="recipe-ingredients-empty">
      <img :src="kaesi" alt="" width="72" height="72" />
      <p>{{ t("recipes.form.noIngredients") }}</p>
    </div>
    <IngredientCardList
      v-else
      ref="cards"
      :rows="rows"
      :too-long="tooLong"
      :compact-ids="compactIds"
      @amount="changeAmount"
      @unit="changeUnit"
      @remove="removeAndFocus"
    />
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
</style>

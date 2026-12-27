<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import QuickRecipeIngredients from "./QuickRecipeIngredients.vue";
import type { FieldError } from "../../api/client";
import IngredientInput from "../../components/IngredientInput.vue";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import { alertText, fieldErrorText } from "../../i18n";
import type { Failure } from "../../recipes/failure";
import {
  MAX_QUANTITY_LENGTH,
  joinQuantity,
  splitQuantity,
} from "../../recipes/quantity";
import type { Recipe, RecipeInput } from "../../recipes/types";
import { MAX_INGREDIENTS } from "../../recipes/useRecipeForm";
import type { SaveResult } from "../../recipes/useSectionSave";
import IngredientCardList from "./IngredientCardList.vue";
import SectionActions from "./SectionActions.vue";

/**
 * Body of the ingredients card in edit mode (#241): one small card per ingredient
 * (IngredientCard) with name, amount, unit and remove button, and the ingredient search below. The two fields map to the
 * single quantity text of the API (see quantity.ts).
 */
const props = defineProps<{
  recipe: Recipe;
  saving: boolean;
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
}>();
const emit = defineEmits<{ close: []; saved: []; dirty: [dirty: boolean] }>();
const { t } = useI18n();

type Row = { ingredientId: number; name: string; amount: string; unit: string };

const rows = ref<Row[]>(
  props.recipe.ingredients.map((line) => ({
    ingredientId: line.ingredientId,
    name: line.name,
    ...splitQuantity(line.quantity),
  })),
);
const state = () =>
  JSON.stringify(
    rows.value.map((r) => [r.ingredientId, joinQuantity(r.amount, r.unit)]),
  );
const initial = state();
const dirty = computed(() => state() !== initial);
watch(dirty, (value) => emit("dirty", value));

const errors = ref<FieldError[]>([]);
const failure = ref<Failure | null>(null);
/** Rows whose amount and unit together exceed the API limit. */
const tooLong = ref<string[]>([]);
const ingredientInput = ref<InstanceType<typeof IngredientInput> | null>(null);
const cards = ref<InstanceType<typeof IngredientCardList> | null>(null);
const compactIds = ref(new Set<number>());
const selectedIds = computed(() =>
  rows.value.map(({ ingredientId }) => ingredientId),
);
function quickAdd(ingredient: Ingredient) {
  if (writesBlocked.value || props.saving || refusal(ingredient)) return;
  compactIds.value.add(ingredient.id);
  add(ingredient);
}

function refusal(ingredient: Ingredient): string | undefined {
  if (rows.value.some((row) => row.ingredientId === ingredient.id)) {
    return t("recipes.form.duplicateIngredient", { name: ingredient.name });
  }
  if (rows.value.length >= MAX_INGREDIENTS) {
    return t("recipes.form.ingredientLimit", { max: MAX_INGREDIENTS });
  }
  return undefined;
}

function add(ingredient: Ingredient): void {
  if (refusal(ingredient)) return;
  rows.value.push({
    ingredientId: ingredient.id,
    name: ingredient.name,
    amount: "",
    unit: "",
  });
}

/** Typed search text that was not taken over: an error at the field, like the recipe form (#95). */
function unchosenError(text: string, unknown: boolean): string {
  const lower = text.toLocaleLowerCase();
  const listed = rows.value.find((r) => r.name.toLocaleLowerCase() === lower);
  const missing = unknown ? "recipes.form.unknown" : "recipes.form.unchosen";
  return t("errors.fieldMessage", {
    field: t("errors.field.ingredients"),
    reason: listed
      ? t("recipes.form.alreadyListed", { name: listed.name })
      : t(missing, { text }),
  });
}

function removeQuick(ingredientId: number): void {
  if (writesBlocked.value || props.saving) return;
  rows.value = rows.value.filter((r) => r.ingredientId !== ingredientId);
  compactIds.value.delete(ingredientId);
}

/** Keeps the keyboard position after a row disappears: the next row, else the previous. */
async function remove(ingredientId: number): Promise<void> {
  const index = rows.value.findIndex((r) => r.ingredientId === ingredientId);
  removeQuick(ingredientId);
  await nextTick();
  if (!cards.value?.focusRemove(index)) ingredientInput.value?.focus();
}

function changeAmount(id: number, value: string): void {
  change(id, "amount", value);
}
function changeUnit(id: number, value: string): void {
  change(id, "unit", value);
}
function change(ingredientId: number, field: "amount" | "unit", value: string) {
  const row = rows.value.find((r) => r.ingredientId === ingredientId);
  if (row) row[field] = value;
}

function isTooLong(row: Row): boolean {
  return (
    (joinQuantity(row.amount, row.unit) ?? "").length > MAX_QUANTITY_LENGTH
  );
}

// Opening the section moves the focus into it: the first amount, or the search when empty.
onMounted(() => {
  if (!cards.value?.focusFirst()) ingredientInput.value?.focus();
});

async function submit(): Promise<void> {
  errors.value = [];
  failure.value = null;
  tooLong.value = rows.value.filter(isTooLong).map((r) => r.name);
  if (ingredientInput.value?.flagUnchosen()) {
    ingredientInput.value.focus();
    return;
  }
  if (tooLong.value.length > 0) return;
  const result = await props.save({
    ingredients: rows.value.map((row) => {
      const quantity = joinQuantity(row.amount, row.unit);
      return quantity
        ? { ingredientId: row.ingredientId, quantity }
        : { ingredientId: row.ingredientId };
    }),
  });
  if (result.kind === "saved") {
    emit("saved");
    emit("close");
  } else if (result.kind === "fields") errors.value = result.errors;
  else if (result.kind === "failed") failure.value = result.failure;
}
</script>

<template>
  <form novalidate class="ingredients-edit" @submit.prevent="submit()">
    <IngredientInput
      ref="ingredientInput"
      class="search"
      :placeholder="t('recipes.form.searchPlaceholder')"
      :refusal="refusal"
      :unchosen-error="unchosenError"
      @select="add"
    />
    <QuickRecipeIngredients
      :selected-ids="selectedIds"
      :disabled="writesBlocked || saving"
      :max-reached="MAX_INGREDIENTS <= selectedIds.length"
      @select="quickAdd"
      @remove="removeQuick"
    />
    <IngredientCardList
      ref="cards"
      :rows="rows"
      :too-long="tooLong"
      :compact-ids="compactIds"
      @amount="changeAmount"
      @unit="changeUnit"
      @remove="remove"
    />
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
.search {
  position: relative;
  margin-top: var(--space-3);
}
/* Named by its label for screen readers; sighted users see the placeholder. */
.search :deep(label) {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* The suggestions lie over the content below instead of pushing it down. */
.search :deep(.ingredient-suggestions) {
  position: absolute;
  top: calc(100% + var(--space-1));
  right: 0;
  left: 0;
  z-index: 5;
  box-shadow: var(--shadow-card);
}
.search :deep(.ingredient-hint) {
  margin: 0;
}
.edit-error {
  margin: var(--space-2) 0 0;
}
</style>

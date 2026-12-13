<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { FieldError } from "../../api/client";
import IngredientInput from "../../components/IngredientInput.vue";
import TrashIcon from "../../components/TrashIcon.vue";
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
import SectionActions from "./SectionActions.vue";

/**
 * Body of the ingredients card in edit mode (#241): one row per ingredient with amount,
 * unit, name and remove button, and the ingredient search below. The two fields map to the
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
const list = ref<HTMLUListElement | null>(null);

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

/** Keeps the keyboard position after a row disappears: the next row, else the previous. */
async function remove(ingredientId: number): Promise<void> {
  const index = rows.value.findIndex((r) => r.ingredientId === ingredientId);
  rows.value = rows.value.filter((r) => r.ingredientId !== ingredientId);
  await nextTick();
  const buttons = list.value?.querySelectorAll<HTMLElement>(".remove");
  const next = buttons?.[Math.min(index, buttons.length - 1)];
  if (next) next.focus();
  else ingredientInput.value?.focus();
}

function isTooLong(row: Row): boolean {
  return (
    (joinQuantity(row.amount, row.unit) ?? "").length > MAX_QUANTITY_LENGTH
  );
}

// Opening the section moves the focus into it: the first amount, or the search when empty.
onMounted(() => {
  const first = list.value?.querySelector<HTMLElement>("input");
  (first ?? null)?.focus();
  if (!first) ingredientInput.value?.focus();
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
    <ul ref="list" class="edit-rows">
      <li v-for="row in rows" :key="row.ingredientId" class="edit-row">
        <label :for="`amount-${row.ingredientId}`" class="visually-hidden">{{
          t("recipes.detail.amountFor", { name: row.name })
        }}</label>
        <input
          :id="`amount-${row.ingredientId}`"
          v-model="row.amount"
          type="text"
          inputmode="decimal"
          class="amount"
          :placeholder="t('recipes.detail.amountPlaceholder')"
          :aria-invalid="tooLong.includes(row.name) ? 'true' : undefined"
        />
        <label :for="`unit-${row.ingredientId}`" class="visually-hidden">{{
          t("recipes.detail.unitFor", { name: row.name })
        }}</label>
        <input
          :id="`unit-${row.ingredientId}`"
          v-model="row.unit"
          type="text"
          class="unit"
          :placeholder="t('recipes.detail.unitPlaceholder')"
          :aria-invalid="tooLong.includes(row.name) ? 'true' : undefined"
        />
        <span :id="`name-${row.ingredientId}`" class="name">{{
          row.name
        }}</span>
        <button
          type="button"
          class="remove"
          :aria-label="t('recipes.form.remove', { name: row.name })"
          @click="remove(row.ingredientId)"
        >
          <TrashIcon />
        </button>
      </li>
    </ul>
    <IngredientInput
      ref="ingredientInput"
      class="search"
      :placeholder="t('recipes.form.searchPlaceholder')"
      :refusal="refusal"
      :unchosen-error="unchosenError"
      @select="add"
    />
    <p v-for="name in tooLong" :key="name" role="alert" class="edit-error">
      {{
        t("recipes.detail.quantityTooLong", {
          name,
          max: MAX_QUANTITY_LENGTH,
        })
      }}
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
.edit-rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
/* Amount 60, unit 72, name, remove 44: one line down to 320 px. */
.edit-row {
  position: relative;
  display: grid;
  grid-template-columns: 60px 72px minmax(0, 1fr) 44px;
  gap: 6px;
  align-items: center;
  padding: 6px 0;
  border-top: 1px solid var(--border);
}
.edit-row input {
  min-width: 0;
  padding-inline: 6px;
}
.name {
  min-width: 0;
  font-size: 0.9375rem;
  font-weight: 500;
  line-height: 1.25;
  hyphens: auto;
  overflow-wrap: break-word;
}
/* A soft box with a grey-violet trash icon, no red. */
.remove {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: #efe7f6;
  color: #6b5a7d;
}
.search {
  position: relative;
  margin-top: var(--space-2);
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
/* Large text on a narrow card (em of the card's own text size): the name gets its own line,
   amount and unit share the next one, the remove button stays at the right. */
@container (max-width: 12em) {
  .edit-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 44px;
    row-gap: 4px;
  }
  .name {
    grid-row: 1;
    grid-column: 1 / 3;
  }
  .remove {
    grid-row: 1 / 3;
    grid-column: 3;
  }
  .edit-row input::placeholder,
  .search :deep(input::placeholder) {
    font-size: 0.75rem;
  }
  .amount {
    grid-row: 2;
    grid-column: 1;
  }
  .unit {
    grid-row: 2;
    grid-column: 2;
  }
}
</style>

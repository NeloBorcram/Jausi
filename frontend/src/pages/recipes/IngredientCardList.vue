<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { MAX_QUANTITY_LENGTH } from "../../recipes/quantity";
import IngredientCard from "./IngredientCard.vue";

/**
 * The ingredient cards of the recipe form and of "Zutaten bearbeiten" with the hint below
 * them. The parent owns the data; this list only shows it and reports changes.
 */
export type CardRow = {
  ingredientId: number;
  name: string;
  amount: string;
  unit: string;
};

defineProps<{
  rows: CardRow[];
  /** Names of the ingredients whose amount and unit together are too long. */
  tooLong?: string[];
  /** Rows added via quick selection may defer quantity entry. */
  compactIds?: Set<number>;
}>();
const emit = defineEmits<{
  amount: [ingredientId: number, value: string];
  unit: [ingredientId: number, value: string];
  remove: [ingredientId: number];
}>();
const { t } = useI18n();

const list = ref<HTMLUListElement | null>(null);
defineExpose({
  /** Focus the remove button at `index` (the last one if it is past the end); false if none. */
  focusRemove(index: number): boolean {
    const buttons = list.value?.querySelectorAll<HTMLElement>(".ic-remove");
    const button = buttons?.[Math.min(index, (buttons?.length ?? 0) - 1)];
    button?.focus();
    return button !== undefined;
  },
  /** Focus the first amount field; false if there is none. */
  focusFirst(): boolean {
    const first = list.value?.querySelector<HTMLElement>("input");
    first?.focus();
    return first != null;
  },
});
</script>

<template>
  <div v-if="rows.length" class="icl">
    <ul ref="list" class="icl-list">
      <IngredientCard
        v-for="row in rows"
        :key="row.ingredientId"
        :ingredient-id="row.ingredientId"
        :name="row.name"
        :amount="row.amount"
        :unit="row.unit"
        :invalid="tooLong?.includes(row.name)"
        :compact="compactIds?.has(row.ingredientId)"
        @update:amount="emit('amount', row.ingredientId, $event)"
        @update:unit="emit('unit', row.ingredientId, $event)"
        @remove="emit('remove', row.ingredientId)"
      />
    </ul>
    <p class="icl-hint">{{ t("recipes.form.unitHint") }}</p>
    <p v-for="name in tooLong" :key="name" role="alert" class="icl-error">
      {{
        t("recipes.detail.quantityTooLong", { name, max: MAX_QUANTITY_LENGTH })
      }}
    </p>
  </div>
</template>

<style scoped>
.icl {
  margin-top: var(--space-3);
}
.icl-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.icl-hint {
  margin: var(--space-1) 0 0;
  color: var(--text-muted);
  font-size: 0.9375rem;
}
.icl-error {
  margin: var(--space-2) 0 0;
}
</style>

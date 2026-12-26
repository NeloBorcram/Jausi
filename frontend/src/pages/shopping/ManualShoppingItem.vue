<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import IngredientInput from "../../components/IngredientInput.vue";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import AppIcon from "../../components/AppIcon.vue";
import {
  categoryForIngredient,
  parseRecipeQuantity,
  recipeItems,
} from "../../shopping/shoppingPlan";
import {
  shoppingCategories,
  categoryKeys,
  type ShoppingCategory,
  type ShoppingItemInput,
} from "../../shopping/types";

const props = defineProps<{
  disabled: boolean;
  add: (item: ShoppingItemInput) => Promise<boolean>;
}>();
const { t } = useI18n();
const name = ref("");
const quantity = ref("");
const category = ref<ShoppingCategory>("OTHER");
const ingredient = ref<Ingredient | null>(null);
const choosing = ref(false);
const canSubmit = computed(() => !props.disabled && name.value.trim() !== "");

watch(name, (value) => {
  if (ingredient.value && value !== ingredient.value.name)
    ingredient.value = null;
});
function select(value: Ingredient): void {
  if (props.disabled) return;
  ingredient.value = value;
  name.value = value.name;
  category.value = categoryForIngredient(value.id);
  choosing.value = false;
}
async function submit(): Promise<void> {
  if (!canSubmit.value) return;
  const amount = parseRecipeQuantity(quantity.value.trim() || null);
  const base = ingredient.value
    ? recipeItems(
        [
          {
            ingredientId: ingredient.value.id,
            name: ingredient.value.name,
            quantity: quantity.value.trim() || null,
          },
        ],
        new Set(),
        new Map(),
        true,
      )[0]
    : {
        name: name.value.trim(),
        ...(amount ?? { quantityText: quantity.value.trim() || null }),
      };
  if (!base || !(await props.add({ ...base, category: category.value })))
    return;
  name.value = "";
  quantity.value = "";
  category.value = "OTHER";
  ingredient.value = null;
  choosing.value = false;
}
</script>

<template>
  <div class="manual-item surface">
    <form @submit.prevent="submit">
      <label for="shopping-manual-name">{{ t("shopping.addItem") }}</label>
      <div class="manual-add-line">
        <input
          id="shopping-manual-name"
          v-model="name"
          type="text"
          maxlength="100"
          :placeholder="t('shopping.itemPlaceholder')"
          :disabled="disabled"
          required
        />
        <button type="submit" :disabled="!canSubmit">
          <AppIcon name="plus" :size="20" /> {{ t("shopping.add") }}
        </button>
      </div>
      <details>
        <summary>{{ t("shopping.optionalDetails") }}</summary>
        <div class="manual-fields">
          <label
            >{{ t("shopping.quantityNote")
            }}<input
              v-model="quantity"
              maxlength="100"
              :placeholder="t('shopping.quantityPlaceholder')"
              :disabled="disabled"
          /></label>
          <label
            >{{ t("shopping.category")
            }}<select v-model="category" :disabled="disabled">
              <option
                v-for="entry in shoppingCategories"
                :key="entry"
                :value="entry"
              >
                {{ t(categoryKeys[entry]) }}
              </option>
            </select></label
          >
        </div>
      </details>
    </form>
    <!-- Catalog search is independent of the free-text form, so Enter selects
         a catalog suggestion rather than accidentally submitting a custom row. -->
    <button
      v-if="!choosing"
      type="button"
      class="catalog-choice btn-secondary"
      :disabled="disabled"
      @click="choosing = true"
    >
      {{ t("shopping.chooseCatalog") }}
    </button>
    <div v-else class="catalog-choice">
      <IngredientInput
        :placeholder="t('shopping.catalogPlaceholder')"
        @select="select"
      />
      <button type="button" class="btn-secondary" @click="choosing = false">
        {{ t("shopping.cancel") }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.manual-item {
  padding: var(--space-3);
  border-radius: 12px;
}
.manual-item form {
  display: grid;
  gap: var(--space-1);
}
.manual-item label {
  font-weight: 600;
}
.manual-add-line {
  display: flex;
  gap: var(--space-1);
}
.manual-add-line input {
  flex: 1;
  min-width: 0;
}
.manual-add-line button {
  align-items: center;
  display: inline-flex;
  gap: 4px;
  margin: 0;
  min-height: 44px;
}
.manual-item input,
.manual-item select {
  min-width: 0;
  width: 100%;
  min-height: 44px;
  color: inherit;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px;
  font: inherit;
}
.manual-item summary {
  min-height: 44px;
  align-content: center;
  cursor: pointer;
}
.manual-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}
.manual-fields label {
  display: grid;
  gap: 4px;
}
.catalog-choice {
  margin-top: var(--space-1);
  min-height: 44px;
}
</style>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import AppIcon from "../../components/AppIcon.vue";
import {
  shoppingCategories,
  categoryKeys,
  unitKeys,
  type ShoppingItem,
  type ShoppingItemEdit,
  type ShoppingUnit,
} from "../../shopping/types";

const props = defineProps<{
  item: ShoppingItem;
  disabled: boolean;
  favorite?: boolean;
  favoritesReady?: boolean;
}>();
const emit = defineEmits<{
  check: [value: boolean];
  edit: [value: ShoppingItemEdit];
  remove: [];
  favorite: [];
}>();
const { t, locale } = useI18n();
const editing = ref(false);
const removing = ref(false);
const draft = reactive({
  category: props.item.category,
  amount: "",
  unit: "COUNT" as ShoppingUnit,
  quantityText: "",
  stock: "",
  pack: "",
});
function startEdit(): void {
  draft.category = props.item.category;
  draft.amount = props.item.amount?.toString() ?? "";
  draft.unit = props.item.unit ?? "COUNT";
  draft.quantityText = props.item.quantityText ?? "";
  draft.stock = props.item.stockAmount?.toString() ?? "";
  draft.pack = props.item.packSize?.toString() ?? "";
  editing.value = true;
  removing.value = false;
}
function reset(): void {
  editing.value = false;
  removing.value = false;
}
watch(() => props.item, reset, { flush: "sync" });

function numberValue(value: string, zeroAllowed: boolean): number | null {
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(value.trim())) return null;
  const number = Number(value.replace(",", "."));
  const factor = draft.unit === "KG" || draft.unit === "L" ? 1000 : 1;
  if (
    !Number.isFinite(number) ||
    number * factor > 1_000_000_000 ||
    number < 0 ||
    (!zeroAllowed && number === 0)
  )
    return null;
  return number;
}
const body = computed<ShoppingItemEdit | null>(() => {
  const hasAmount = draft.amount.trim() !== "";
  if (!hasAmount)
    return {
      category: draft.category,
      checked: props.item.checked,
      quantityText: draft.quantityText.trim() || null,
      amount: null,
      unit: null,
      stockAmount: null,
      packSize: null,
    };
  const amount = numberValue(draft.amount, false);
  const stockAmount = draft.stock.trim()
    ? numberValue(draft.stock, true)
    : null;
  const packSize = draft.pack.trim() ? numberValue(draft.pack, false) : null;
  if (
    amount === null ||
    (draft.stock.trim() && stockAmount === null) ||
    (draft.pack.trim() && packSize === null)
  )
    return null;
  return {
    category: draft.category,
    checked: props.item.checked,
    amount,
    unit: draft.unit,
    quantityText: null,
    stockAmount,
    packSize,
  };
});
function unitChanged(): void {
  // An old numeric stock or package size belongs to the old unit.
  draft.stock = "";
  draft.pack = "";
}
function save(): void {
  if (body.value && !props.disabled) emit("edit", body.value);
}
const fmt = (n: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 3 }).format(n);
function measure(n: number, unit: ShoppingItem["unit"]): string {
  if (!unit) return fmt(n);
  if (n >= 1000 && (unit === "G" || unit === "ML")) {
    return fmt(n / 1000) + " " + t(unitKeys[unit === "G" ? "KG" : "L"]);
  }
  return fmt(n) + " " + t(unitKeys[unit]);
}
const primary = computed(() => {
  const row = props.item;
  if (row.missingAmount === 0) return t("shopping.covered");
  if (row.packages !== null && row.packSize !== null) {
    return t(
      "shopping.packages",
      {
        count: fmt(row.packages),
        size: measure(row.packSize, row.unit),
      },
      row.packages,
    );
  }
  return row.missingAmount !== null
    ? measure(row.missingAmount, row.unit)
    : row.quantityText;
});
const demand = computed(() => {
  const row = props.item;
  return row.amount !== null &&
    (row.stockAmount !== null || row.packSize !== null)
    ? t("shopping.demandSummary", {
        demand: measure(row.amount, row.unit),
        stock:
          row.stockAmount === null
            ? t("shopping.unknownStock")
            : measure(row.stockAmount, row.unit),
      })
    : null;
});
</script>

<template>
  <li class="shopping-row" :class="{ 'shopping-row--checked': item.checked }">
    <div class="shopping-row-head">
      <button
        class="shopping-tick"
        type="button"
        role="checkbox"
        :aria-checked="item.checked"
        :aria-label="
          t(item.checked ? 'shopping.uncheck' : 'shopping.check', {
            name: item.name,
          })
        "
        :disabled="disabled"
        @click="emit('check', !item.checked)"
      >
        <span class="shopping-tick-box" aria-hidden="true"
          ><AppIcon v-if="item.checked" name="check" :size="18"
        /></span>
        <span class="shopping-item-text">
          <strong>{{ item.name }}</strong>
          <span v-if="primary">{{ primary }}</span>
          <small v-if="demand">{{ demand }}</small>
        </span>
      </button>
      <button
        v-if="!editing && favoritesReady"
        class="shopping-edit shopping-star btn-secondary"
        type="button"
        :disabled="disabled"
        :aria-pressed="favorite ?? false"
        :aria-label="
          t(
            favorite
              ? 'shopping.favorites.unstarFor'
              : 'shopping.favorites.starFor',
            { name: item.name },
          )
        "
        :title="
          t(
            favorite
              ? 'shopping.favorites.unstarFor'
              : 'shopping.favorites.starFor',
            { name: item.name },
          )
        "
        @click="emit('favorite')"
      >
        <span aria-hidden="true">{{ favorite ? "★" : "☆" }}</span>
      </button>
      <button
        v-if="!editing"
        class="shopping-edit btn-secondary"
        type="button"
        :disabled="disabled"
        :aria-label="t('shopping.editFor', { name: item.name })"
        @click="startEdit"
      >
        <AppIcon name="pencil" :size="18" />
      </button>
    </div>
    <form v-if="editing" class="shopping-edit-form" @submit.prevent="save">
      <label>
        {{ t("shopping.category") }}
        <select v-model="draft.category" :disabled="disabled">
          <option
            v-for="category in shoppingCategories"
            :key="category"
            :value="category"
          >
            {{ t(categoryKeys[category]) }}
          </option>
        </select>
      </label>
      <div class="shopping-measures">
        <label
          >{{ t("shopping.demandAmount")
          }}<input
            v-model="draft.amount"
            type="text"
            inputmode="decimal"
            maxlength="14"
            :disabled="disabled"
        /></label>
        <label
          >{{ t("shopping.unit")
          }}<select
            v-model="draft.unit"
            :disabled="disabled"
            @change="unitChanged"
          >
            <option
              v-for="unit in ['G', 'KG', 'ML', 'L', 'COUNT']"
              :key="unit"
              :value="unit"
            >
              {{ t(unitKeys[unit]) }}
            </option>
          </select></label
        >
      </div>
      <label v-if="!draft.amount.trim()"
        >{{ t("shopping.quantityNote")
        }}<input
          v-model="draft.quantityText"
          maxlength="100"
          :disabled="disabled"
      /></label>
      <div v-else class="shopping-measures">
        <label
          >{{ t("shopping.stockAmount")
          }}<input
            v-model="draft.stock"
            type="text"
            inputmode="decimal"
            maxlength="14"
            :disabled="disabled"
        /></label>
        <label
          >{{ t("shopping.packSize")
          }}<input
            v-model="draft.pack"
            type="text"
            inputmode="decimal"
            maxlength="14"
            :disabled="disabled"
        /></label>
      </div>
      <p v-if="!body" role="alert">{{ t("shopping.invalidNumber") }}</p>
      <div class="row-actions">
        <button
          type="button"
          class="btn-secondary"
          :disabled="disabled"
          @click="reset"
        >
          {{ t("shopping.cancel") }}
        </button>
        <button type="submit" :disabled="disabled || !body">
          {{ t("shopping.save") }}
        </button>
        <button
          v-if="!removing"
          type="button"
          class="btn-secondary row-remove"
          :disabled="disabled"
          @click="removing = true"
        >
          <AppIcon name="trash" :size="18" /> {{ t("shopping.removeItem") }}
        </button>
      </div>
      <div v-if="removing" class="row-actions">
        <span>{{ t("shopping.confirmRemove") }}</span>
        <button
          type="button"
          class="btn-secondary"
          :disabled="disabled"
          @click="removing = false"
        >
          {{ t("shopping.cancel") }}
        </button>
        <button
          type="button"
          class="row-remove"
          :disabled="disabled"
          @click="emit('remove')"
        >
          {{ t("shopping.removeItem") }}
        </button>
      </div>
    </form>
  </li>
</template>

<style scoped>
.shopping-row {
  list-style: none;
  border-bottom: 1px solid var(--border);
  padding-block: 4px;
  min-width: 0;
}
.shopping-row-head {
  display: flex;
  gap: var(--space-1);
  align-items: flex-start;
}
.shopping-tick {
  flex: 1;
  min-width: 0;
  min-height: 48px;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  color: var(--text);
  background: transparent;
  padding: 8px;
  border: 0;
  text-align: left;
  margin: 0;
  white-space: normal;
  border-radius: 8px;
}
.shopping-tick:hover {
  background: var(--surface-secondary, var(--surface));
}
.shopping-tick-box {
  display: grid;
  place-items: center;
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  border: 1.5px solid var(--violet);
  border-radius: 8px;
  color: white;
}
.shopping-row--checked .shopping-tick-box {
  background: var(--violet);
}
.shopping-item-text {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 2px;
  overflow-wrap: anywhere;
  font-weight: 400;
}
.shopping-item-text strong {
  font-size: 1rem;
}
.shopping-item-text small {
  font-size: 0.875rem;
  color: var(--text-muted);
}
.shopping-row--checked .shopping-item-text {
  text-decoration: line-through;
  color: var(--text-muted);
}
.shopping-edit {
  min-width: 44px;
  min-height: 44px;
  display: grid;
  place-items: center;
  margin: 0;
  padding: 8px;
}
.shopping-star {
  font-size: 1.25rem;
  line-height: 1;
}
.shopping-star[aria-pressed="true"] {
  color: var(--violet);
}
.shopping-edit-form {
  margin: 0 0 var(--space-2) 28px;
  display: grid;
  gap: var(--space-2);
}
.shopping-edit-form label {
  display: grid;
  gap: 3px;
  font-size: 0.9rem;
}
.shopping-edit-form input,
.shopping-edit-form select {
  min-width: 0;
  width: 100%;
  min-height: 44px;
  background: var(--surface);
  color: inherit;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px;
  font: inherit;
}
.shopping-measures {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}
.row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}
.row-actions button {
  min-height: 44px;
  margin: 0;
}
.row-remove {
  color: var(--danger);
  border-color: var(--danger);
  background: var(--surface);
}
@media (max-width: 360px) {
  .shopping-edit-form {
    margin-left: 0;
  }
}
</style>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { captureSessionScope } from "../../account/sessionScope";
import { sessionRevision, useSession } from "../../account/useSession";
import {
  searchShoppingSuggestions,
  type ShoppingSuggestion,
} from "../../shopping/shoppingSuggestions";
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
const { t, locale } = useI18n();
const session = useSession();
const searchId = useId();
const suggestions = ref<ShoppingSuggestion[]>([]);
const active = ref(-1);
const focused = ref(false);
let searchGeneration = 0;
let pending: ReturnType<typeof setTimeout> | undefined;
const nameInput = ref<HTMLInputElement | null>(null);
const name = ref("");
const quantity = ref("");
const category = ref<ShoppingCategory>("OTHER");
const ingredient = ref<Ingredient | null>(null);
const choosing = ref(false);
const clearing = ref(false);
const confirmClear = ref(false);
const historyMessage = ref("");
const canSubmit = computed(() => !props.disabled && name.value.trim() !== "");

function closeSuggestions() {
  searchGeneration++;
  clearTimeout(pending);
  suggestions.value = [];
  active.value = -1;
}
function suggest() {
  closeSuggestions();
  const search = name.value.trim();
  if (
    !focused.value ||
    !search ||
    props.disabled ||
    session.state.value !== "signedIn"
  )
    return;
  const generation = searchGeneration;
  const owns = captureSessionScope();
  pending = setTimeout(async () => {
    const found = await searchShoppingSuggestions(search);
    if (
      generation === searchGeneration &&
      owns() &&
      focused.value &&
      !props.disabled
    )
      suggestions.value = found;
  }, 150);
}
watch(name, (value) => {
  if (ingredient.value && value !== ingredient.value.name)
    ingredient.value = null;
  suggest();
});
watch([() => props.disabled, locale], suggest);
watch(
  sessionRevision,
  () => {
    closeSuggestions();
    name.value = "";
    quantity.value = "";
    category.value = "OTHER";
    ingredient.value = null;
    choosing.value = false;
    focused.value = false;
    clearing.value = false;
    confirmClear.value = false;
    historyMessage.value = "";
  },
  { flush: "sync" },
);
onBeforeUnmount(closeSuggestions);

async function chooseSuggestion(item: ShoppingSuggestion) {
  if (props.disabled) return;
  focused.value = false;
  closeSuggestions();
  if (item.ingredientId !== null)
    select({ id: item.ingredientId, name: item.name });
  else {
    ingredient.value = null;
    name.value = item.name;
  }
  category.value = item.category;
  const owns = captureSessionScope();
  await submit();
  await nextTick();
  if (!owns()) return;
  nameInput.value?.focus();
  focused.value =
    !!nameInput.value && nameInput.value === document.activeElement;
}
function move(step: number) {
  if (suggestions.value.length)
    active.value =
      active.value < 0
        ? step > 0
          ? 0
          : suggestions.value.length - 1
        : (active.value + step + suggestions.value.length) %
          suggestions.value.length;
}
function onEnter(event: KeyboardEvent) {
  const item = suggestions.value[active.value];
  if (!item) return;
  event.preventDefault();
  void chooseSuggestion(item);
}
function select(value: Ingredient): void {
  if (props.disabled) return;
  ingredient.value = value;
  name.value = value.name;
  category.value = categoryForIngredient(value.id);
  choosing.value = false;
}
async function submit(): Promise<void> {
  if (!canSubmit.value) return;
  closeSuggestions();
  const owns = captureSessionScope();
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
  if (
    !base ||
    !(await props.add({ ...base, category: category.value })) ||
    !owns()
  )
    return;
  name.value = "";
  quantity.value = "";
  category.value = "OTHER";
  ingredient.value = null;
  choosing.value = false;
}
async function clearHistory() {
  const owns = captureSessionScope();
  clearing.value = true;
  historyMessage.value = "";
  closeSuggestions();
  const result = await request("delete", "/shopping-history").catch(() => null);
  if (!owns()) return;
  clearing.value = false;
  confirmClear.value = false;
  historyMessage.value = t(
    result?.ok ? "shopping.historyCleared" : "shopping.historyClearFailed",
  );
}
</script>

<template>
  <div class="manual-item surface">
    <form @submit.prevent="submit">
      <label for="shopping-manual-name">{{ t("shopping.addItem") }}</label>
      <div class="manual-add-line">
        <input
          id="shopping-manual-name"
          ref="nameInput"
          v-model="name"
          type="text"
          role="combobox"
          autocomplete="off"
          aria-autocomplete="list"
          :aria-expanded="0 < suggestions.length"
          :aria-controls="suggestions.length ? searchId : undefined"
          :aria-activedescendant="
            0 <= active ? searchId + '-' + active : undefined
          "
          @focus="
            focused = true;
            suggest();
          "
          @blur="
            focused = false;
            closeSuggestions();
          "
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.esc.prevent="closeSuggestions"
          @keydown.enter="onEnter"
          maxlength="100"
          :placeholder="t('shopping.itemPlaceholder')"
          :disabled="disabled"
          required
        />
        <button type="submit" :disabled="!canSubmit">
          <AppIcon name="plus" :size="20" /> {{ t("shopping.add") }}
        </button>
      </div>
      <ul
        v-if="suggestions.length"
        :id="searchId"
        role="listbox"
        class="shopping-suggestions"
        :aria-label="t('shopping.suggestions')"
      >
        <li
          v-for="(suggestion, index) in suggestions"
          :id="searchId + '-' + index"
          :key="suggestion.ingredientId ?? suggestion.name"
          role="option"
          :aria-selected="active === index"
          @pointerdown.prevent
          @click="chooseSuggestion(suggestion)"
        >
          <span>{{ suggestion.name }}</span>
          <small v-if="suggestion.uses">{{ t("shopping.usedBefore") }}</small>
          <AppIcon name="plus" :size="18" />
        </li>
      </ul>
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
      <details>
        <summary>{{ t("shopping.clearHistory") }}</summary>
        <p v-if="confirmClear">{{ t("shopping.clearHistoryConfirm") }}</p>
        <button
          v-if="!confirmClear"
          type="button"
          class="btn-secondary"
          :disabled="disabled || clearing"
          @click="confirmClear = true"
        >
          {{ t("shopping.clearHistory") }}
        </button>
        <template v-else>
          <button
            type="button"
            class="btn-secondary"
            :disabled="disabled || clearing"
            @click="clearHistory"
          >
            {{ t("shopping.clearHistory") }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            :disabled="clearing"
            @click="confirmClear = false"
          >
            {{ t("shopping.cancel") }}
          </button>
        </template>
        <p v-if="historyMessage" role="status">{{ historyMessage }}</p>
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
.shopping-suggestions {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 15rem;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
}
.shopping-suggestions li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 20px;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.shopping-suggestions li + li {
  border-top: 1px solid var(--border);
}
.shopping-suggestions li small {
  color: var(--text-muted);
}
.shopping-suggestions li[aria-selected="true"] {
  background: var(--surface-2, var(--surface));
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
.shopping-suggestions li svg {
  grid-column: 3;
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

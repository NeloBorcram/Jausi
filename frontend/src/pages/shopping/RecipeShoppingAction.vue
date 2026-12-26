<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useShoppingWorkspace } from "../../shopping/useShoppingWorkspace";
import { parseRecipeQuantity, recipeItems } from "../../shopping/shoppingPlan";
import { unitKeys, failureKeys, type RecipeLine } from "../../shopping/types";
import AppIcon from "../../components/AppIcon.vue";

const props = withDefaults(
  defineProps<{
    ingredients: RecipeLine[];
    missingIds?: ReadonlySet<number> | null;
    enabled: boolean;
    compact?: boolean;
  }>(),
  { missingIds: null, compact: false },
);
const { t } = useI18n();
const id = useId();
const workspace = useShoppingWorkspace(() => props.enabled);
const { available, loaded, lists, busy, failure, list } = workspace;
const mode = ref<"all" | "missing" | null>(null);
const sufficient = ref(new Set<number>());
const quantities = ref<Record<number, string>>({});
const chooseId = ref<number | "new">("new");
const newName = ref("");
const success = ref<number | null>(null);
const heading = ref<HTMLElement | null>(null);
let trigger: HTMLElement | null = null;
const detailRows = computed(() =>
  props.ingredients.flatMap((line) => {
    const parsed = parseRecipeQuantity(line.quantity);
    return parsed ? [{ ...line, ...parsed }] : [];
  }),
);
const stock = computed(() => {
  const entries = new Map<number, number>();
  for (const [ingredientId, text] of Object.entries(quantities.value)) {
    if (!text.trim() || !/^\d+(?:[.,]\d{1,3})?$/.test(text.trim())) continue;
    const value = Number(text.replace(",", "."));
    const row = detailRows.value.find(
      (row) => row.ingredientId === Number(ingredientId),
    );
    if (
      row &&
      Number.isFinite(value) &&
      value >= 0 &&
      value * (row.unit === "KG" || row.unit === "L" ? 1000 : 1) <=
        1_000_000_000
    ) {
      entries.set(Number(ingredientId), value);
    }
  }
  return entries;
});
const invalidStock = computed(() =>
  Object.entries(quantities.value).some(
    ([id, value]) => value.trim() !== "" && !stock.value.has(Number(id)),
  ),
);
const inputs = computed(() =>
  recipeItems(
    props.ingredients,
    sufficient.value,
    stock.value,
    mode.value === "all",
  ),
);
const canSubmit = computed(
  () =>
    available.value &&
    loaded.value &&
    failure.value !== "load" &&
    !busy.value &&
    (chooseId.value !== "new" || newName.value.trim() !== "") &&
    !invalidStock.value &&
    inputs.value.length > 0 &&
    failure.value !== "uncertain",
);

function clear(): void {
  mode.value = null;
  sufficient.value = new Set();
  quantities.value = {};
  chooseId.value = "new";
  newName.value = "";
  success.value = null;
}

watch(
  available,
  (allowed) => {
    if (!allowed) clear();
  },
  { flush: "sync" },
);
// Do not silently use a captured selection if someone edited the recipe.
watch(() => props.ingredients, clear, { flush: "sync" });

function changeMode(value: "all" | "missing"): void {
  mode.value = value;
  quantities.value = {};
  sufficient.value = new Set(
    value === "missing" && props.missingIds
      ? props.ingredients
          .filter((line) => !props.missingIds!.has(line.ingredientId))
          .map((line) => line.ingredientId)
      : [],
  );
}

async function begin(
  value: "all" | "missing",
  event: MouseEvent,
): Promise<void> {
  if (!available.value || busy.value) return;
  trigger = event.currentTarget as HTMLElement;
  success.value = null;
  changeMode(value);
  newName.value = t("shopping.defaultListName");
  await nextTick();
  heading.value?.focus();
  if (await workspace.loadLists()) chooseId.value = lists.value[0]?.id ?? "new";
}

function toggleHave(ingredientId: number): void {
  if (busy.value) return;
  const next = new Set(sufficient.value);
  if (next.has(ingredientId)) next.delete(ingredientId);
  else next.add(ingredientId);
  sufficient.value = next;
}

async function close(): Promise<void> {
  if (busy.value) return;
  clear();
  await nextTick();
  trigger?.focus();
}

async function save(): Promise<void> {
  if (!canSubmit.value) return;
  const planned = inputs.value;
  let target = chooseId.value;
  if (target === "new") {
    if (!(await workspace.createList(newName.value.trim())) || !list.value)
      return;
    target = list.value.id;
    chooseId.value = target; // An add failure must never create a second list.
  }
  if (!(await workspace.addItems(target, planned))) return;
  success.value = target;
  mode.value = null;
  quantities.value = {};
}
</script>

<template>
  <section
    v-if="available"
    class="recipe-shopping"
    :class="{ 'recipe-shopping--compact': compact }"
    :aria-label="t('shopping.plan')"
  >
    <div v-if="mode === null" class="shopping-actions">
      <button
        v-if="compact"
        type="button"
        class="btn-secondary"
        @click="begin('missing', $event)"
      >
        <AppIcon name="shopping-cart" :size="18" /> {{ t("shopping.plan") }}
      </button>
      <template v-else>
        <button type="button" @click="begin('missing', $event)">
          <AppIcon name="shopping-cart" :size="20" />
          {{ t("shopping.addMissing") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          @click="begin('all', $event)"
        >
          {{ t("shopping.addAll") }}
        </button>
      </template>
    </div>
    <div v-if="success !== null" role="status" class="shopping-success">
      {{ t("shopping.added") }}
      <RouterLink :to="{ name: 'shopping', query: { list: success } }">{{
        t("shopping.openList")
      }}</RouterLink>
    </div>
    <div
      v-if="mode !== null"
      class="shopping-panel surface"
      @keydown.esc="close"
    >
      <h3 ref="heading" tabindex="-1">{{ t("shopping.plan") }}</h3>
      <div class="shopping-actions" :aria-label="t('shopping.mode')">
        <button
          type="button"
          class="btn-secondary"
          :aria-pressed="mode === 'missing'"
          :disabled="busy"
          @click="changeMode('missing')"
        >
          {{ t("shopping.addMissing") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :aria-pressed="mode === 'all'"
          :disabled="busy"
          @click="changeMode('all')"
        >
          {{ t("shopping.addAll") }}
        </button>
      </div>
      <template v-if="mode === 'missing'">
        <p>{{ t("shopping.checkStock") }}</p>
        <p class="shopping-note">
          {{
            t(
              missingIds === null
                ? "shopping.stockUnknown"
                : "shopping.stockHint",
            )
          }}
        </p>
        <div class="shopping-chips">
          <button
            v-for="ingredient in ingredients"
            :key="ingredient.ingredientId"
            type="button"
            :disabled="busy"
            :aria-pressed="sufficient.has(ingredient.ingredientId)"
            @click="toggleHave(ingredient.ingredientId)"
          >
            <AppIcon
              v-if="sufficient.has(ingredient.ingredientId)"
              name="check"
              :size="16"
            />
            {{ ingredient.name }}
          </button>
        </div>
        <details v-if="detailRows.length">
          <summary>{{ t("shopping.exactStock") }}</summary>
          <p class="shopping-note">{{ t("shopping.exactStockHint") }}</p>
          <label
            v-for="row in detailRows"
            :key="row.ingredientId"
            class="shopping-stock-row"
          >
            <span>{{ `${row.name} (${row.quantity})` }}</span>
            <input
              v-model="quantities[row.ingredientId]"
              type="text"
              inputmode="decimal"
              maxlength="14"
              :aria-label="
                t('shopping.stockFor', {
                  name: row.name,
                  unit: t(unitKeys[row.unit]),
                })
              "
              :placeholder="t(unitKeys[row.unit])"
              :disabled="busy"
            />
          </label>
          <p v-if="invalidStock" role="alert">
            {{ t("shopping.invalidNumber") }}
          </p>
        </details>
      </template>
      <p v-else class="shopping-note">{{ t("shopping.addAllHint") }}</p>
      <p v-if="busy" role="status">{{ t("status.loading") }}</p>
      <template v-if="loaded">
        <label :for="id + '-list'" class="shopping-label">{{
          t("shopping.targetList")
        }}</label>
        <select :id="id + '-list'" v-model="chooseId" :disabled="busy">
          <option v-for="entry in lists" :key="entry.id" :value="entry.id">
            {{ entry.name }}
          </option>
          <option value="new">{{ t("shopping.newList") }}</option>
        </select>
        <label v-if="chooseId === 'new'" class="shopping-label">
          {{ t("shopping.listName") }}
          <input
            v-model="newName"
            type="text"
            maxlength="100"
            :disabled="busy"
          />
        </label>
      </template>
      <p v-if="failure" role="alert">{{ t(failureKeys[failure]) }}</p>
      <RouterLink
        v-if="failure === 'uncertain'"
        :to="{
          name: 'shopping',
          query: { list: chooseId === 'new' ? undefined : chooseId },
        }"
        >{{ t("shopping.openList") }}</RouterLink
      >
      <p v-if="!inputs.length" role="status">
        {{ t("shopping.nothingToAdd") }}
      </p>
      <div class="shopping-actions">
        <button
          type="button"
          class="btn-secondary"
          :disabled="busy"
          @click="close"
        >
          {{ t("shopping.cancel") }}
        </button>
        <button
          v-if="!loaded && failure === 'load'"
          type="button"
          :disabled="busy"
          @click="begin(mode, $event)"
        >
          {{ t("status.retry") }}
        </button>
        <button type="button" :disabled="!canSubmit" @click="save">
          {{ t("shopping.addPlanned", { count: inputs.length }) }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.recipe-shopping {
  margin-block: var(--space-3);
  min-width: 0;
}
.shopping-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.shopping-actions button {
  min-height: 44px;
  margin: 0;
  display: inline-flex;
  gap: 6px;
  justify-content: center;
  align-items: center;
}
.shopping-panel {
  display: grid;
  gap: var(--space-2);
  margin-block: var(--space-2);
  padding: var(--space-3);
  border-radius: 14px;
}
.shopping-panel h3,
.shopping-panel p {
  margin: 0;
}
.shopping-note {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.shopping-label {
  display: grid;
  gap: var(--space-1);
  font-weight: 600;
}
.shopping-panel select,
.shopping-panel input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px;
  color: inherit;
  background: var(--surface);
  font: inherit;
}
.shopping-panel summary {
  cursor: pointer;
  min-height: 44px;
  align-content: center;
  font-weight: 600;
}
.shopping-stock-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 6rem);
  gap: var(--space-2);
  align-items: center;
  margin-block: var(--space-1);
}
.shopping-chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.shopping-chips button {
  margin: 0;
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px dashed currentColor;
  border-radius: 999px;
  background: var(--surface);
  color: var(--violet-dark);
  white-space: normal;
  text-align: left;
}
.shopping-chips button[aria-pressed="true"],
.shopping-actions button[aria-pressed="true"] {
  border-style: solid;
  background: var(--violet);
  color: white;
}
.shopping-success {
  padding-block: var(--space-2);
}
.recipe-shopping--compact .shopping-panel {
  padding: var(--space-2);
}
@media (max-width: 440px) {
  .shopping-actions button {
    flex: 1 1 8rem;
  }
}
</style>

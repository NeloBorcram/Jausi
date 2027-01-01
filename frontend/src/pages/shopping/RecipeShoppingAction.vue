<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision } from "../../account/useSession";
import { captureSessionScope } from "../../account/sessionScope";
import {
  defaultShoppingListName,
  preferredShoppingList,
  rememberShoppingList,
  shoppingTransferBusy,
  startShoppingTransfer,
} from "../../shopping/activeShoppingList";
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
    beforeBegin?: () => Promise<boolean>;
  }>(),
  { missingIds: null, compact: false, beforeBegin: undefined },
);
const { t } = useI18n();
const id = useId();
const workspace = useShoppingWorkspace(() => props.enabled);
const { available, loaded, lists, busy, failure, list } = workspace;
const activeLists = computed(() =>
  lists.value.filter((entry) => !entry.archived),
);
const mode = ref<"all" | "missing" | null>(null);
const preparing = ref(false);
let disposed = false;
type StockStatus = "enough" | "missing" | "unknown";
const statuses = ["enough", "missing", "unknown"] as const;
const checks = ref<Record<number, StockStatus>>({});
const sufficient = computed(
  () =>
    new Set(
      Object.entries(checks.value)
        .filter(([, value]) => value === "enough")
        .map(([id]) => Number(id)),
    ),
);
const quantities = ref<Record<number, string>>({});
const chooseId = ref<number | "new">("new");
const success = ref<number | null>(null);
const heading = ref<HTMLElement | null>(null);
let trigger: HTMLElement | null = null;
let generation = 0;
const selectedListName = computed(() =>
  chooseId.value === "new"
    ? defaultShoppingListName(t("shopping.defaultListName"), lists.value)
    : (lists.value.find(({ id }) => id === chooseId.value)?.name ??
      t("shopping.targetList")),
);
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
const writablePlan = computed(
  () =>
    mode.value !== null &&
    available.value &&
    loaded.value &&
    failure.value !== "load" &&
    !busy.value &&
    !invalidStock.value &&
    inputs.value.length > 0 &&
    failure.value !== "uncertain",
);

const canSubmit = computed(
  () => writablePlan.value && !shoppingTransferBusy.value,
);

function clear(): void {
  generation++;
  mode.value = null;
  checks.value = {};
  quantities.value = {};
  chooseId.value = "new";
  success.value = null;
}

watch([available, sessionRevision], clear, { flush: "sync" });
onBeforeUnmount(() => {
  disposed = true;
  generation++;
});
// Do not silently use a captured selection if someone edited the recipe.
watch(() => props.ingredients, clear, { flush: "sync" });

function changeMode(value: "all" | "missing"): void {
  mode.value = value;
  quantities.value = {};
  // A pantry presence check is not a measured quantity. Missing is a useful
  // hint, but nothing is skipped until the cook actually confirms "enough".
  checks.value = Object.fromEntries(
    props.ingredients.map(({ ingredientId }) => [
      ingredientId,
      value === "missing" && props.missingIds?.has(ingredientId)
        ? "missing"
        : "unknown",
    ]),
  );
}

function stockStatus(ingredientId: number): StockStatus {
  const measured = stock.value.get(ingredientId);
  const required = detailRows.value.find(
    (row) => row.ingredientId === ingredientId,
  )?.amount;
  if (measured !== undefined && required !== undefined)
    return measured >= required ? "enough" : "missing";
  return checks.value[ingredientId] ?? "unknown";
}

function chooseStock(ingredientId: number, status: StockStatus): void {
  if (busy.value || shoppingTransferBusy.value) return;
  checks.value[ingredientId] = status;
  // A later simple check replaces an explicit amount; never silently retain
  // a conflicting quantity after the user deliberately changes their answer.
  delete quantities.value[ingredientId];
}

const beginBlocked = computed(
  () =>
    !available.value ||
    preparing.value ||
    busy.value ||
    shoppingTransferBusy.value ||
    failure.value === "uncertain",
);

async function begin(
  value: "all" | "missing",
  event: MouseEvent,
): Promise<void> {
  if (beginBlocked.value) return;
  if (props.beforeBegin) {
    // Capture the real button before the async question; currentTarget becomes null.
    trigger = event.currentTarget as HTMLElement;
    const currentSession = captureSessionScope();
    preparing.value = true;
    try {
      if (!(await props.beforeBegin()) || !currentSession() || disposed) return;
      await nextTick(); // the selected private copy can replace the ingredients
    } finally {
      preparing.value = false;
    }
    if (!currentSession() || disposed || beginBlocked.value) return;
  }
  const release = value === "all" ? startShoppingTransfer() : null;
  if (value === "all" && !release) return;
  const current = ++generation;
  if (event.currentTarget) trigger = event.currentTarget as HTMLElement;
  success.value = null;
  changeMode(value);
  try {
    await nextTick();
    if (value === "missing") heading.value?.focus();
    if (!(await workspace.loadLists()) || current !== generation) return;
    chooseId.value = preferredShoppingList(lists.value) ?? "new";
    if (value === "all") await savePlan(current);
  } finally {
    release?.();
  }
}

async function close(): Promise<void> {
  if (busy.value || shoppingTransferBusy.value) return;
  clear();
  await nextTick();
  trigger?.focus();
}

async function save(): Promise<void> {
  if (!canSubmit.value) return;
  const release = startShoppingTransfer();
  if (!release) return;
  try {
    await savePlan(generation);
  } finally {
    release();
  }
}

async function savePlan(current: number): Promise<void> {
  if (!writablePlan.value || current !== generation) return;
  const planned = inputs.value;
  let target = chooseId.value;
  if (target === "new") {
    if (
      !(await workspace.createList(
        defaultShoppingListName(t("shopping.defaultListName"), lists.value),
      )) ||
      !list.value
    )
      return;
    target = list.value.id;
    rememberShoppingList(target);
    if (current !== generation) return;
    chooseId.value = target; // An add failure must never create a second list.
  }
  if (!(await workspace.addItems(target, planned)) || current !== generation)
    return;
  rememberShoppingList(target);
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
    <p :id="`${id}-shopping-entry`" class="shopping-entry-heading">
      {{ t("shopping.addToList") }}
    </p>
    <div
      class="shopping-actions shopping-entry"
      role="group"
      :aria-labelledby="`${id}-shopping-entry`"
    >
      <button
        type="button"
        :class="compact ? 'btn-secondary' : ''"
        :aria-expanded="mode === 'missing'"
        :aria-label="
          props.missingIds === null
            ? t('shopping.addMissing')
            : t('shopping.addMissingCount', { count: props.missingIds.size })
        "
        :disabled="
          preparing || busy || shoppingTransferBusy || failure === 'uncertain'
        "
        @click="mode === 'missing' ? close() : begin('missing', $event)"
      >
        <AppIcon name="shopping-cart" :size="18" />
        <span>{{
          props.missingIds === null
            ? t("shopping.missingShort")
            : t("shopping.missingCount", { count: props.missingIds.size })
        }}</span>
      </button>
      <button
        type="button"
        class="btn-secondary"
        :aria-label="t('shopping.addAll')"
        :disabled="
          preparing || busy || shoppingTransferBusy || failure === 'uncertain'
        "
        @click="begin('all', $event)"
      >
        <AppIcon name="shopping-cart" :size="18" />
        <span>{{ t("shopping.allShort") }}</span>
      </button>
    </div>
    <p v-if="mode === null && failure === 'uncertain'" role="alert">
      {{ t(failureKeys.uncertain) }}
      <RouterLink :to="{ name: 'shopping' }">{{
        t("shopping.openList")
      }}</RouterLink>
    </p>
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
        <ul class="shopping-checks">
          <li v-for="ingredient in ingredients" :key="ingredient.ingredientId">
            <div class="shopping-check-label">
              <strong>{{ ingredient.name }}</strong>
              <span v-if="ingredient.quantity">{{ ingredient.quantity }}</span>
            </div>
            <div
              class="shopping-check-options"
              role="group"
              :aria-label="ingredient.name"
            >
              <button
                v-for="status in statuses"
                :key="status"
                type="button"
                :disabled="busy || shoppingTransferBusy"
                :aria-pressed="stockStatus(ingredient.ingredientId) === status"
                @click="chooseStock(ingredient.ingredientId, status)"
              >
                {{ t(`shopping.stockStatus.${status}`) }}
              </button>
            </div>
          </li>
        </ul>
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
      <details v-if="loaded" class="shopping-target">
        <summary>
          {{ t("shopping.targetList") }}{{ ":" }} {{ selectedListName }}
        </summary>
        <label :for="id + '-list'" class="shopping-label">{{
          t("shopping.targetList")
        }}</label>
        <select
          :id="id + '-list'"
          v-model="chooseId"
          :disabled="busy || shoppingTransferBusy"
        >
          <option
            v-for="entry in activeLists"
            :key="entry.id"
            :value="entry.id"
          >
            {{ entry.name }}
          </option>
          <option value="new">{{ t("shopping.newList") }}</option>
        </select>
      </details>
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
          :disabled="busy || shoppingTransferBusy"
          @click="close"
        >
          {{ t("shopping.cancel") }}
        </button>
        <button
          v-if="failure === 'load'"
          type="button"
          :disabled="busy || shoppingTransferBusy"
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
.shopping-entry {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  align-items: stretch;
}
.shopping-entry-heading {
  font-weight: 600;
  margin: 0 0 var(--space-2);
}
.shopping-entry button {
  min-width: 0;
  padding-inline: var(--space-2);
  white-space: normal;
  overflow-wrap: normal;
  word-break: normal;
}
.shopping-entry :deep(svg) {
  flex: 0 0 auto;
}
.shopping-checks {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: var(--space-2);
}
.shopping-checks li {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: var(--space-2);
  min-width: 0;
}
.shopping-check-label {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  padding-bottom: var(--space-1);
  overflow-wrap: anywhere;
}
.shopping-check-label span {
  color: var(--text-muted);
  font-size: 0.875rem;
}
.shopping-check-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}
.shopping-check-options button {
  min-width: 0;
  min-height: 44px;
  margin: 0;
  padding: 6px 3px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font-weight: 600;
  font-size: 0.875rem;
  white-space: normal;
  overflow-wrap: anywhere;
}
.shopping-check-options button[aria-pressed="true"] {
  /* Deliberately only change paint, never padding, weight, border width or label. */
  background: var(--violet);
  color: white;
  border-color: var(--violet);
}
.shopping-target summary {
  overflow-wrap: anywhere;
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

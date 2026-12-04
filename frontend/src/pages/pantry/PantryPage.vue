<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import IngredientInput from "../../components/IngredientInput.vue";
import { errorText } from "../../i18n";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";
import { groupByLetter } from "../../pantry/groupByLetter";
import { usePantry, type PantryItem } from "../../pantry/usePantry";

const { t } = useI18n();
const {
  items,
  loaded,
  isEmpty,
  failure,
  offlineSince,
  loading,
  load,
  retry,
  add,
  remove,
  lastRemoved,
  undoRemove,
} = usePantry();
useOfflineCopy(() => offlineSince.value);

onMounted(load);
// Back online: reload, so the banner and the list follow the connection (US-30).
onUnmounted(onReconnect(load));

const addField = ref<InstanceType<typeof IngredientInput> | null>(null);
const list = ref<HTMLElement | null>(null);
const headingId = useId();
const groups = computed(() => groupByLetter(items.value));
/** The items in the order they appear on screen, across all letter groups. */
const shown = computed(() => groups.value.flatMap((group) => group.items));

function removeButton(ingredientId: number): HTMLElement | null | undefined {
  return list.value?.querySelector(`[data-ingredient-id="${ingredientId}"]`);
}

/** Keeps the keyboard position after a row disappears: the next row, else the previous. */
async function removeAndFocus(ingredientId: number): Promise<void> {
  const index = shown.value.findIndex((i) => i.ingredientId === ingredientId);
  await remove(ingredientId);
  if (items.value.some((i) => i.ingredientId === ingredientId)) return;
  // "Already there" may be about the removed ingredient.
  addField.value?.clearMessage();
  await nextTick();
  // The next row now sits at the removed one's index; after the last row that is the previous one.
  const target = shown.value[Math.min(index, shown.value.length - 1)];
  const button = target ? removeButton(target.ingredientId) : null;
  (button ?? addField.value?.$el.querySelector("input"))?.focus();
}

async function save(ingredient: { id: number; name: string }) {
  await add(ingredient);
  return failure.value === null;
}

function alreadyThere(ingredient: { id: number; name: string }) {
  return items.value.some((item) => item.ingredientId === ingredient.id)
    ? t("pantry.alreadyThere", { name: ingredient.name })
    : undefined;
}

async function undoAndFocus(item: PantryItem): Promise<void> {
  await undoRemove(item);
  await nextTick();
  const button = removeButton(item.ingredientId);
  (button ?? addField.value?.$el.querySelector("input"))?.focus();
}
</script>

<template>
  <h1>{{ t("pages.pantry.title") }}</h1>
  <IngredientInput
    v-if="!writesBlocked"
    ref="addField"
    class="pantry-add"
    :placeholder="t('pantry.add')"
    :refusal="alreadyThere"
    :save="save"
  />
  <p v-if="loading" role="status">{{ t("status.loading") }}</p>
  <p v-if="failure && failure.kind !== 'offline'" role="alert">
    {{ errorText(failure) }}
  </p>
  <p v-if="failure && !loaded && !loading">
    <button type="button" @click="retry">{{ t("status.retry") }}</button>
  </p>
  <template v-if="isEmpty">
    <p>{{ t("pantry.empty") }}</p>
    <p v-if="!writesBlocked">{{ t("pantry.emptyAdd") }}</p>
  </template>
  <template v-else-if="items.length">
    <p class="pantry-count">{{ t("pantry.count", items.length) }}</p>
    <div ref="list" role="group" :aria-label="t('pantry.list')">
      <template v-for="group in groups" :key="group.letter">
        <h2 :id="`${headingId}-${group.letter}`" class="pantry-letter">
          {{ group.letter }}
        </h2>
        <ul
          :aria-labelledby="`${headingId}-${group.letter}`"
          class="pantry-rows"
        >
          <li
            v-for="item in group.items"
            :key="item.ingredientId"
            class="pantry-row"
          >
            <span>{{ item.name }}</span>
            <button
              v-if="!writesBlocked"
              type="button"
              :data-ingredient-id="item.ingredientId"
              :aria-label="t('pantry.remove', { name: item.name })"
              @click="removeAndFocus(item.ingredientId)"
            ></button>
          </li>
        </ul>
      </template>
    </div>
  </template>
  <!-- Permanent live region: only its text changes, so screen readers announce the removal. -->
  <div
    v-if="!writesBlocked"
    role="status"
    :class="lastRemoved ? 'undo-bar' : 'undo-idle'"
  >
    <template v-if="lastRemoved">
      <span>{{ t("pantry.removed", { name: lastRemoved.name }) }}</span>
      <button type="button" @click="undoAndFocus(lastRemoved)">
        {{ t("pantry.undo") }}
      </button>
    </template>
  </div>
</template>

<style scoped>
/* The field is named by a label for screen readers; sighted users see the placeholder. */
.pantry-add :deep(label) {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.pantry-count {
  margin: var(--space-3) 0 var(--space-2);
  color: var(--text-muted);
  font-size: 0.95rem;
}
.pantry-letter {
  margin: var(--space-3) 0 var(--space-1);
  color: var(--violet);
  font-size: 0.85rem;
}
.pantry-rows {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.pantry-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding-left: var(--space-3);
}
/* Rows without a remove button (offline) need the right inset the button would otherwise provide. */
.pantry-row:not(:has(> button)) {
  padding-right: var(--space-3);
}
.pantry-row + .pantry-row {
  border-top: 1px solid var(--border);
}
.pantry-row span {
  min-width: 0;
}
.pantry-row button {
  flex: none;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font-size: 1.4rem;
  line-height: 1;
}
.pantry-row button::before {
  content: "\d7";
}
/* Phones: keep the bar above the fixed navigation. */
@media (max-width: 1023.98px) {
  .undo-bar {
    bottom: calc(56px + var(--space-3) + env(safe-area-inset-bottom));
  }
}
.undo-idle {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.undo-bar {
  position: sticky;
  bottom: var(--space-3);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-top: var(--space-4);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--text);
  color: #fff;
}
.undo-bar button {
  margin: 0;
  border: 0;
  background: transparent;
  color: var(--green);
}
.undo-bar button:hover:not(:disabled) {
  background: rgb(255 255 255 / 15%);
}
</style>

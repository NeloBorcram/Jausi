<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import IngredientInput from "../../components/IngredientInput.vue";
import { errorText } from "../../i18n";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";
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

const addField = ref<{ $el: HTMLElement } | null>(null);
const chipList = ref<HTMLElement | null>(null);

function chipButton(ingredientId: number): HTMLElement | null | undefined {
  return chipList.value?.querySelector(
    `[data-ingredient-id="${ingredientId}"]`,
  );
}

/** Keeps the keyboard position after a chip disappears or returns: the next chip, else the previous. */
async function removeAndFocus(ingredientId: number): Promise<void> {
  const index = items.value.findIndex((i) => i.ingredientId === ingredientId);
  await remove(ingredientId);
  if (items.value.some((i) => i.ingredientId === ingredientId)) return;
  await nextTick();
  // The next chip now sits at the removed one's index; after the last chip that is the previous one.
  const target = items.value[Math.min(index, items.value.length - 1)];
  const button = target ? chipButton(target.ingredientId) : null;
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
  const button = chipButton(item.ingredientId);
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
  <p v-if="failure" role="alert">{{ errorText(failure) }}</p>
  <p v-if="failure && !loaded && !loading">
    <button type="button" @click="retry">{{ t("status.retry") }}</button>
  </p>
  <template v-if="isEmpty">
    <p>{{ t("pantry.empty") }}</p>
    <p v-if="!writesBlocked">{{ t("pantry.emptyAdd") }}</p>
  </template>
  <template v-else-if="items.length">
    <p class="pantry-count">{{ t("pantry.count", items.length) }}</p>
    <ul ref="chipList" :aria-label="t('pantry.list')" class="pantry-chips">
      <li v-for="item in items" :key="item.ingredientId" class="pantry-chip">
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
.pantry-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.pantry-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: 44px;
  padding-left: var(--space-3);
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
}
/* Without a remove button (offline) the name needs the same space on the right as on the left. */
.pantry-chip span:last-child {
  margin-right: var(--space-3);
}
.pantry-chip button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-muted);
  font-size: 1.4rem;
  line-height: 1;
}
.pantry-chip button::before {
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

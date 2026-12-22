<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  useId,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import OfflineHint from "../../offline/OfflineHint.vue";
import AppIcon from "../../components/AppIcon.vue";
import ActionBar from "../../components/ActionBar.vue";
import HeroCard from "../../components/HeroCard.vue";
import StateCard from "../../components/StateCard.vue";
import cheeseImage from "../../assets/figures/kaesi.webp";
import pearImage from "../../assets/figures/peri.webp";
import brocImage from "../../assets/avatars/broc.webp";
import IngredientInput from "../../components/IngredientInput.vue";
import TrashIcon from "../../components/TrashIcon.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";
import { groupByLetter } from "../../pantry/groupByLetter";
import { usePantry, type PantryItem } from "../../pantry/usePantry";

const { t, locale } = useI18n();
const {
  items,
  loaded,
  isEmpty,
  failure,
  unsent,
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
// Catalog names come in the UI language: reload them after a language switch (#180).
watch(locale, () => void load());
// Back online: reload, so the banner and the list follow the connection (US-30).
onUnmounted(onReconnect(load));

const addField = ref<InstanceType<typeof IngredientInput> | null>(null);
/** The suggestions could not be loaded. */
const searchAlert = computed(() => alertText(addField.value?.failure ?? null));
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

/** The message of a failed change; each is shown where the change was tried. */
function unsentText(action: "add" | "delete" | "restore"): string | null {
  if (unsent.value?.action !== action) return null;
  return alertText({ kind: "offline" }, action);
}

function deleteFailed(ingredientId: number): boolean {
  return (
    unsent.value?.action === "delete" &&
    unsent.value.ingredientId === ingredientId
  );
}

async function undoAndFocus(item: PantryItem): Promise<void> {
  await undoRemove(item);
  await nextTick();
  const button = removeButton(item.ingredientId);
  (button ?? addField.value?.$el.querySelector("input"))?.focus();
}
</script>

<template>
  <HeroCard tone="green" variant="list">
    <template #title>{{ t("pages.pantry.title") }}</template>
    <template #subtitle>{{ t("pantry.subtitle") }}</template>
    <template v-if="items.length" #chip>{{
      t("pantry.count", items.length)
    }}</template>
    <template #medallion>
      <img :src="brocImage" alt="" width="62" height="62" />
    </template>
  </HeroCard>
  <!-- Hidden, not removed, while offline: it keeps what was typed. -->
  <ActionBar
    v-show="!writesBlocked"
    class="pantry-bar"
    variant="pantry"
    model-value=""
    :placeholder="t('pantry.add')"
    :action-label="t('pantry.addButton')"
    :quiet="!addField?.hasText"
    @action="addField?.submitOrFocus()"
  >
    <template #field>
      <IngredientInput
        ref="addField"
        class="pantry-add"
        :placeholder="t('pantry.add')"
        :refusal="alreadyThere"
        :save="save"
        messages-outside
      />
    </template>
  </ActionBar>
  <!-- Below the pill, not inside it. Permanent live region: only its text changes. -->
  <div v-show="!writesBlocked" class="pantry-messages">
    <AppIcon v-if="addField?.status.done" name="check" :size="20" />
    <p role="status" class="ingredient-hint">{{ addField?.status.text }}</p>
    <p v-if="searchAlert" role="alert">{{ searchAlert }}</p>
  </div>
  <OfflineHint v-if="writesBlocked">
    {{ t("offline.writeBlocked") }}
  </OfflineHint>
  <StateCard
    v-if="failure?.kind === 'offline' && !loaded"
    :figure="pearImage"
    :title="t('offline.nothingStored')"
  >
    <template v-if="!loading" #actions>
      <button type="button" class="btn-secondary" @click="retry">
        {{ t("status.retry") }}
      </button>
    </template>
  </StateCard>
  <p v-if="loading" role="status">{{ t("status.loading") }}</p>
  <WriteAlert v-if="unsentText('add')">{{ unsentText("add") }}</WriteAlert>
  <p v-if="alertText(failure)" role="alert">{{ alertText(failure) }}</p>
  <p v-if="failure && failure.kind !== 'offline' && !loaded && !loading">
    <button type="button" @click="retry">{{ t("status.retry") }}</button>
  </p>
  <StateCard
    v-if="isEmpty"
    :figure="cheeseImage"
    :title="t('pantry.empty')"
    :text="
      writesBlocked
        ? t('pantry.emptyJoke')
        : `${t('pantry.emptyJoke')} ${t('pantry.emptyAdd')}`
    "
  >
    <template v-if="!writesBlocked" #actions>
      <button
        type="button"
        class="btn-primary"
        @click="addField?.submitOrFocus()"
      >
        {{ t("pantry.emptyAction") }}
      </button>
    </template>
  </StateCard>
  <template v-else-if="items.length">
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
            class="surface pantry-row"
          >
            <span>{{ item.name }}</span>
            <button
              v-if="!writesBlocked"
              type="button"
              :data-ingredient-id="item.ingredientId"
              :aria-label="t('pantry.remove', { name: item.name })"
              @click="removeAndFocus(item.ingredientId)"
            >
              <TrashIcon />
            </button>
            <WriteAlert v-if="deleteFailed(item.ingredientId)">
              {{ unsentText("delete") }}
            </WriteAlert>
          </li>
        </ul>
      </template>
    </div>
  </template>
  <!-- Stays at the bottom of the screen: the undo bar and the message of a failed undo. -->
  <div class="undo-dock">
    <WriteAlert v-if="unsentText('restore')" class="undo-failed">
      {{ unsentText("restore") }}
    </WriteAlert>
    <!-- Permanent live region: only its text changes, so screen readers announce the removal. -->
    <div
      v-if="!writesBlocked"
      role="status"
      :class="lastRemoved ? 'undo-bar' : 'undo-idle visually-hidden'"
    >
      <template v-if="lastRemoved">
        <span>{{ t("pantry.removed", { name: lastRemoved.name }) }}</span>
        <button type="button" @click="undoAndFocus(lastRemoved)">
          {{ t("pantry.undo") }}
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.pantry-bar {
  margin: 14px 0;
}
.pantry-add {
  flex: 1;
  min-width: 0;
}
.pantry-add :deep(input) {
  width: 100%;
  min-height: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  outline: none;
  background: transparent;
  font-size: 16px;
}
.pantry-add :deep(input::placeholder) {
  color: #6b6072;
  opacity: 1;
}
/* Suggestions open under the bar, not inside the pill. */
.pantry-add :deep(.ingredient-suggestions) {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  left: 0;
  z-index: 5;
  box-shadow: 0 8px 24px rgba(74, 52, 112, 0.2);
}
.pantry-messages {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0 6px;
  margin: 0 16px;
  font-weight: 600;
}
.pantry-messages :deep(svg) {
  flex: none;
  margin-top: 0.125rem;
  color: var(--ok-text);
}
.pantry-messages p {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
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
}
.pantry-letter {
  margin: 14px 0 6px;
  color: #3f6b12;
  font-size: 15px;
  font-weight: 800;
}
.pantry-rows {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  background: none;
  border: none;
  box-shadow: none;
}
.pantry-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 64px;
  padding: 0 0 0 var(--space-3);
  border: 1px solid #e3ecd5;
  border-radius: 16px;
  background: #fff;
  /* prettier-ignore */
  box-shadow: 0 4px 12px rgba(63,107,18,.09);
  font-size: 17px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
/* Rows without a remove button (offline) need the right inset the button would otherwise provide. */
.pantry-row:not(:has(> button)) {
  padding-right: var(--space-3);
}
.pantry-row span {
  min-width: 0;
}
.pantry-row {
  flex-wrap: wrap;
}
.pantry-row p {
  flex-basis: 100%;
  margin: 0 0 var(--space-2);
}
.pantry-row button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: var(--space-1) 10px var(--space-1) var(--space-1);
  padding: 0;
  border: 1px solid #d9c8ec;
  border-radius: 12px;
  background: #f1e9f7;
  color: #6b4c9a;
}
.undo-dock {
  position: sticky;
  bottom: var(--space-3);
}
.undo-failed {
  margin: var(--space-3) 0 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--surface);
}
.undo-bar {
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
/* Phones: keep the bar above the fixed navigation. */
@media (max-width: 1023.98px) {
  .undo-dock {
    bottom: calc(var(--bottom-nav) + var(--space-3));
  }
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

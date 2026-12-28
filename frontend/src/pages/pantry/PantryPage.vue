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
import { useExperiencePathHints } from "../../account/experiencePaths";
import { sessionRevision, useSession } from "../../account/useSession";
import OfflineHint from "../../offline/OfflineHint.vue";
import AppIcon from "../../components/AppIcon.vue";
import ActionBar from "../../components/ActionBar.vue";
import HeroCard from "../../components/HeroCard.vue";
import StateCard from "../../components/StateCard.vue";
import StarterCatalog from "../recipes/StarterCatalog.vue";
import QuickPantryPicker from "./QuickPantryPicker.vue";
import SharedPantryPanel from "./SharedPantryPanel.vue";
import { useHousehold } from "../../household/useHousehold";
import PreferenceWizardInvitation from "./PreferenceWizardInvitation.vue";
import carrotImage from "../../assets/moehrchen-tasche.webp";
import breziImage from "../../assets/figures/brezi.webp";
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
import {
  usePantry,
  type PantryItem,
  type UndoOffer,
} from "../../pantry/usePantry";

const { t, locale } = useI18n();
const { visible: pathVisible } = useExperiencePathHints();
const home = useHousehold(() => pathVisible("household"));
const { household } = home;
const sharedAvailable = computed(
  () => !!household.value?.sharedPantryAvailable && !writesBlocked.value,
);
const pantryScope = ref<"shared" | "personal">("personal");
watch(
  sharedAvailable,
  (enabled) => {
    pantryScope.value = enabled ? "shared" : "personal";
  },
  { flush: "sync" },
);
watch(
  sessionRevision,
  () => {
    pantryScope.value = "personal";
  },
  { flush: "sync" },
);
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
  useUp,
  putBack,
  undoOffer,
  undo,
} = usePantry();
useOfflineCopy(() => offlineSince.value);

onMounted(load);
// Catalog names come in the UI language: reload them after a language switch (#180).
watch(locale, () => void load());
// Back online: reload, so the banner and the list follow the connection (US-30).
onUnmounted(onReconnect(load));

const addField = ref<InstanceType<typeof IngredientInput> | null>(null);
const quickOpen = ref(false);
const recipeAction = ref<HTMLElement | null>(null);
let quickTrigger: HTMLElement | null = null;
const session = useSession();
let openedRevision = -1;
const canQuickWrite = () =>
  session.state.value === "signedIn" &&
  !writesBlocked.value &&
  loaded.value &&
  !loading.value;
const canSaveQuick = () =>
  canQuickWrite() && openedRevision === sessionRevision.value;
watch(sessionRevision, () => {
  quickOpen.value = false;
  quickTrigger = null;
});
function openQuick(event?: MouseEvent) {
  if (!canQuickWrite()) return;
  const trigger = event?.currentTarget ?? document.activeElement;
  quickTrigger = trigger instanceof HTMLElement ? trigger : null;
  openedRevision = sessionRevision.value;
  quickOpen.value = true;
}
async function focusPantryInput(): Promise<void> {
  await nextTick();
  addField.value?.$el.querySelector("input")?.focus();
}
function plusAction() {
  if (addField.value?.hasText || !canQuickWrite()) {
    addField.value?.submitOrFocus();
  } else {
    openQuick();
  }
}
async function closeQuick() {
  const trigger = quickTrigger;
  quickTrigger = null;
  quickOpen.value = false;
  await nextTick();
  // The empty-state button disappears after a successful first selection.
  if (
    trigger?.isConnected &&
    trigger !== document.body &&
    !trigger.matches(":disabled")
  ) {
    trigger.focus();
  } else {
    (
      recipeAction.value?.querySelector("a") ??
      addField.value?.$el.querySelector("input")
    )?.focus();
  }
}
/** The suggestions could not be loaded. */
const searchAlert = computed(() => alertText(addField.value?.failure ?? null));
const list = ref<HTMLElement | null>(null);
const headingId = useId();

/** "usedUp" is what is missing at home and so works as a shopping list. */
type Filter = "all" | "present" | "usedUp";
const filter = ref<Filter>("all");
const present = computed(() => items.value.filter((item) => !item.usedUp));
const usedUp = computed(() => items.value.filter((item) => item.usedUp));
const filters = computed(() => [
  { key: "all" as const, label: "pantry.filterAll", items: items.value },
  {
    key: "present" as const,
    label: "pantry.filterPresent",
    items: present.value,
  },
  { key: "usedUp" as const, label: "pantry.filterUsedUp", items: usedUp.value },
]);
const filtered = computed(
  () => filters.value.find(({ key }) => key === filter.value)!.items,
);
const countText = (n: number) => (n > 99 ? "99+" : String(n));

const groups = computed(() => groupByLetter(filtered.value));
/** The items in the order they appear on screen, across all letter groups. */
const shown = computed(() => groups.value.flatMap((group) => group.items));

/** The tick of a row; with "remove" its remove button, if the row has one. */
function control(
  ingredientId: number,
  kind: "tick" | "remove",
): HTMLElement | null | undefined {
  const row = list.value;
  return (
    (kind === "remove" &&
      row?.querySelector<HTMLElement>(`[data-remove-id="${ingredientId}"]`)) ||
    row?.querySelector<HTMLElement>(`[data-ingredient-id="${ingredientId}"]`)
  );
}

/**
 * Runs a change and keeps the keyboard position if the row disappears, because it was removed
 * or no longer fits the filter: the next row, else the previous.
 */
async function changeAndFocus(
  change: (ingredientId: number) => Promise<void>,
  ingredientId: number,
): Promise<void> {
  const index = shown.value.findIndex((i) => i.ingredientId === ingredientId);
  await change(ingredientId);
  if (failure.value !== null) return;
  // "Already there" may be about the changed ingredient.
  addField.value?.clearMessage();
  await nextTick();
  if (shown.value.some((i) => i.ingredientId === ingredientId)) return;
  // The next row now sits at the old index; after the last row that is the previous one.
  const target = shown.value[Math.min(index, shown.value.length - 1)];
  const button = target
    ? control(target.ingredientId, change === remove ? "remove" : "tick")
    : null;
  (button ?? addField.value?.$el.querySelector("input"))?.focus();
}

function toggle(item: PantryItem): Promise<void> {
  return changeAndFocus(item.usedUp ? putBack : useUp, item.ingredientId);
}

async function save(ingredient: { id: number; name: string }) {
  await add(ingredient);
  return failure.value === null;
}

function alreadyThere(ingredient: { id: number; name: string }) {
  return present.value.some((item) => item.ingredientId === ingredient.id)
    ? t("pantry.alreadyThere", { name: ingredient.name })
    : undefined;
}

/** The message of a failed change; each is shown where the change was tried. */
function unsentText(
  action: "add" | "delete" | "restore" | "change",
): string | null {
  if (unsent.value?.action !== action) return null;
  return alertText({ kind: "offline" }, action);
}

/** The message of a failed tick or removal, shown in its row. */
function rowFailure(ingredientId: number): string | null {
  if (unsent.value?.ingredientId !== ingredientId) return null;
  return unsentText("delete") ?? unsentText("change");
}

async function undoAndFocus({ kind, item }: UndoOffer): Promise<void> {
  await undo(item);
  await nextTick();
  const button = control(
    item.ingredientId,
    kind === "removed" ? "remove" : "tick",
  );
  (button ?? addField.value?.$el.querySelector("input"))?.focus();
}
</script>

<template>
  <div
    v-if="sharedAvailable"
    class="pantry-scope"
    role="group"
    :aria-label="t('household.pantryScope')"
  >
    <button
      type="button"
      :class="pantryScope === 'shared' ? 'btn-primary' : 'btn-secondary'"
      :aria-pressed="pantryScope === 'shared'"
      @click="pantryScope = 'shared'"
    >
      {{ t("household.sharedPantry") }}
    </button>
    <button
      type="button"
      :class="pantryScope === 'personal' ? 'btn-primary' : 'btn-secondary'"
      :aria-pressed="pantryScope === 'personal'"
      @click="pantryScope = 'personal'"
    >
      {{ t("household.personalPantry") }}
    </button>
    <RouterLink class="btn-secondary" :to="{ name: 'household' }">{{
      t("household.title")
    }}</RouterLink>
  </div>
  <div v-else-if="pathVisible('household')" class="household-entry">
    <RouterLink class="btn-secondary" :to="{ name: 'household' }">{{
      t("household.title")
    }}</RouterLink>
  </div>
  <SharedPantryPanel
    v-if="sharedAvailable && pantryScope === 'shared' && household"
    :key="household.id"
    :household-id="household.id"
    @unavailable="home.refresh"
  />
  <template v-else>
    <HeroCard tone="green" variant="list">
      <template #title>{{ t("pages.pantry.title") }}</template>
      <template #subtitle>{{ t("pantry.subtitle") }}</template>
      <template v-if="items.length" #chip>{{
        t("pantry.count", present.length)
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
      :action-label="
        addField?.hasText || !canQuickWrite()
          ? t('pantry.addButton')
          : t('quickPantry.open')
      "
      :action-popup="
        !addField?.hasText && canQuickWrite() ? 'dialog' : undefined
      "
      :quiet="!addField?.hasText"
      @action="plusAction"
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
    <PreferenceWizardInvitation @close="focusPantryInput" />
    <QuickPantryPicker
      v-if="quickOpen"
      :pantry="items"
      :blocked="!canSaveQuick()"
      :can-write="canSaveQuick"
      :save="save"
      @close="closeQuick"
    />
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
      <template
        v-if="!writesBlocked && pathVisible('pantry-quick-start')"
        #actions
      >
        <button
          type="button"
          class="btn-primary"
          aria-haspopup="dialog"
          :disabled="!canQuickWrite()"
          @click="openQuick"
        >
          {{ t("pantry.emptyAction") }}
        </button>
      </template>
    </StateCard>
    <template v-else-if="items.length">
      <div
        v-if="loaded && present.length"
        ref="recipeAction"
        class="pantry-recipe-action"
      >
        <RouterLink
          class="btn-secondary"
          :to="{
            name: 'archive',
            query:
              !writesBlocked &&
              pathVisible('starter-catalog') &&
              pathVisible('starter-pantry-matching')
                ? { cook: '1' }
                : {},
          }"
        >
          <AppIcon name="book" :size="18" />
          {{ t("pantry.cookAction") }}
        </RouterLink>
      </div>
      <div
        class="filter-pills pantry-filters"
        role="group"
        :aria-label="t('pantry.filterLabel')"
      >
        <button
          v-for="option in filters"
          :key="option.key"
          type="button"
          class="filter-pills__pill"
          :aria-pressed="filter === option.key"
          @click="filter = option.key"
        >
          {{ t(option.label) }}
          <span class="filter-pills__count">{{
            countText(option.items.length)
          }}</span>
        </button>
      </div>
      <StateCard
        v-if="!filtered.length && filter === 'usedUp'"
        class="pantry-state"
        info
        :figure="carrotImage"
        :title="t('pantry.noneUsedUpTitle')"
        :text="t('pantry.noneUsedUpText')"
      />
      <StateCard
        v-else-if="!filtered.length"
        class="pantry-state"
        info
        :figure="breziImage"
        :title="t('pantry.nonePresentTitle')"
        :text="t('pantry.nonePresentText')"
      >
        <template #actions>
          <button type="button" class="btn-primary" @click="filter = 'usedUp'">
            {{ t("pantry.showUsedUp") }}
          </button>
        </template>
      </StateCard>
      <div v-else ref="list" role="group" :aria-label="t('pantry.list')">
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
              :class="{ 'pantry-row--used-up': item.usedUp }"
            >
              <!-- Offline the row looks the same but cannot be ticked. -->
              <component
                :is="writesBlocked ? 'span' : 'button'"
                v-bind="
                  writesBlocked
                    ? {}
                    : {
                        type: 'button',
                        role: 'checkbox',
                        'aria-checked': !item.usedUp,
                        'aria-label': item.name,
                        'data-ingredient-id': item.ingredientId,
                      }
                "
                class="pantry-tick"
                @click="writesBlocked || toggle(item)"
              >
                <span class="pantry-tick__mark">
                  <AppIcon
                    v-if="!item.usedUp"
                    name="check"
                    :size="18"
                    :stroke-width="2.6"
                  />
                </span>
                <span class="pantry-tick__text">
                  <span>{{ item.name }}</span>
                  <small v-if="item.usedUp">{{
                    t("pantry.usedUpState")
                  }}</small>
                </span>
              </component>
              <button
                v-if="item.usedUp && !writesBlocked"
                type="button"
                class="pantry-remove"
                :data-remove-id="item.ingredientId"
                :aria-label="t('pantry.remove', { name: item.name })"
                @click="changeAndFocus(remove, item.ingredientId)"
              >
                <TrashIcon />
              </button>
              <WriteAlert v-if="rowFailure(item.ingredientId)">
                {{ rowFailure(item.ingredientId) }}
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
      <!-- Permanent live region: only its text changes, so screen readers announce the change. -->
      <div
        v-if="!writesBlocked"
        role="status"
        :class="undoOffer ? 'undo-bar' : 'undo-idle visually-hidden'"
      >
        <template v-if="undoOffer">
          <span>{{
            t(`pantry.${undoOffer.kind}`, { name: undoOffer.item.name })
          }}</span>
          <button type="button" @click="undoAndFocus(undoOffer)">
            {{ t("pantry.undo") }}
          </button>
        </template>
      </div>
    </div>
    <StarterCatalog
      v-if="
        isEmpty && !writesBlocked && !loading && pathVisible('starter-catalog')
      "
      :variants-enabled="pathVisible('starter-variants')"
      :pantry-matching-enabled="pathVisible('starter-pantry-matching')"
    />
  </template>
</template>

<style scoped>
.pantry-scope {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.pantry-scope > *,
.household-entry > * {
  min-height: 44px;
  margin: 0;
}
.household-entry {
  margin-bottom: var(--space-2);
  display: flex;
  justify-content: flex-end;
}
.pantry-state {
  margin-top: 14px;
}
.pantry-recipe-action {
  margin-block: var(--space-3);
}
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
  padding: 0;
  border: 1px solid #e3ecd5;
  border-radius: 16px;
  background: #fff;
  /* prettier-ignore */
  box-shadow: 0 4px 12px rgba(63,107,18,.09);
  font-size: 17px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.pantry-row {
  flex-wrap: wrap;
}
/* Used up: quiet and dashed, so what is there stands out. */
.pantry-row--used-up {
  border: 1px dashed #b9adc2;
  background: #f5f1f3;
  box-shadow: none;
}
/* 320 px: all three filters stay on one line. */
@media (max-width: 339.98px) {
  .pantry-filters .filter-pills__pill {
    gap: 5px;
    padding-left: 9px;
  }
}
/* The whole row up to the remove button is the target, not only the round mark. */
.pantry-tick {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 62px;
  margin: 0;
  padding: 8px var(--space-3) 8px 12px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
}
button.pantry-tick {
  cursor: pointer;
}
button.pantry-tick:hover:not(:disabled) {
  background: transparent;
}
.pantry-tick__mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 2px solid var(--color-green);
  border-radius: 50%;
  background: var(--color-green);
  color: #fff;
}
.pantry-row--used-up .pantry-tick__mark {
  border-color: var(--border-strong);
  background: #fff;
}
.pantry-tick__text {
  min-width: 0;
}
.pantry-row--used-up .pantry-tick__text {
  color: var(--text-muted);
}
.pantry-tick__text small {
  display: block;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
}
.pantry-row p {
  flex-basis: 100%;
  margin: 0 var(--space-3) var(--space-2);
}
.pantry-remove {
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

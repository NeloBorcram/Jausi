<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { sessionRevision } from "../../account/useSession";
import { useExperiencePathHints } from "../../account/experiencePaths";
import { writesBlocked } from "../../offline/offlineStatus";
import AppIcon from "../../components/AppIcon.vue";
import {
  defaultShoppingListName,
  preferredShoppingList,
  rememberShoppingList,
  shoppingTransferBusy,
  startShoppingTransfer,
} from "../../shopping/activeShoppingList";
import {
  displayGroups,
  useShoppingDisplay,
} from "../../shopping/shoppingDisplay";
import ShoppingDisplayOptions from "./ShoppingDisplayOptions.vue";
import {
  categoryKeys,
  failureKeys,
  unitKeys,
  type ShoppingFavorite,
  type ShoppingItemInput,
} from "../../shopping/types";
import { useShoppingWorkspace } from "../../shopping/useShoppingWorkspace";
import ManualShoppingItem from "./ManualShoppingItem.vue";
import ShoppingRow from "./ShoppingRow.vue";
import ShoppingGuestShare from "./ShoppingGuestShare.vue";
import ShoppingMemberPanel from "./ShoppingMemberPanel.vue";
import ShoppingFinishAction from "./ShoppingFinishAction.vue";
import { useHousehold } from "../../household/useHousehold";

const { t, locale } = useI18n();
const route = useRoute();
const hints = useExperiencePathHints();
const home = useHousehold(() => hints.visible("household"));
const sharedPantryAvailable = computed(
  () => !!home.household.value?.sharedPantryAvailable,
);
const destination = ref<"PERSONAL" | "HOUSEHOLD">("PERSONAL");
watch(sharedPantryAvailable, (available) => {
  if (!available) destination.value = "PERSONAL";
});
const manageOpen = ref(false);
const composerOpen = ref(false);
const confirmClearReceived = ref(false);
async function openComposer() {
  composerOpen.value = true;
  await nextTick();
  document.getElementById("shopping-manual-name")?.focus();
}
async function closeComposer() {
  composerOpen.value = false;
  await nextTick();
  document.getElementById("shopping-add-trigger")?.focus();
}
const workspace = useShoppingWorkspace(() => hints.visible("shopping-list"));
const {
  list,
  lists,
  loaded,
  busy,
  failure,
  available,
  favorites,
  favoritesLoaded,
  isOwner,
} = workspace;
const rename = ref("");
const deleting = ref(false);
const leaving = ref(false);
const joinCode = ref("");
const validJoinCode = computed(() =>
  /^[A-Za-z0-9_-]{43}$/.test(joinCode.value.trim()),
);
const checkingAvailability = ref(true);
const showAllFavorites = ref(false);
const canExpandFavorites = computed(() => favorites.value.length > 6);
const favoriteStatus = ref("");
const liveUpdates = ref(false);
const liveUpdateMessage = ref("");
try {
  liveUpdates.value =
    localStorage.getItem("jausi.shopping.live-updates") === "true";
} catch {
  /* Optional preference. */
}
watch(liveUpdates, (value) => {
  try {
    localStorage.setItem("jausi.shopping.live-updates", String(value));
  } catch {
    /* Keep in memory. */
  }
  if (!value) liveUpdateMessage.value = "";
});
function listSignature() {
  return JSON.stringify(
    list.value?.items.map(
      ({
        id,
        checked,
        name,
        category,
        amount,
        quantityText,
        missingAmount,
        packages,
        received,
      }) => [
        id,
        checked,
        name,
        category,
        amount,
        quantityText,
        missingAmount,
        packages,
        received,
      ],
    ),
  );
}
async function pollList() {
  if (!list.value) return;
  const id = list.value.id;
  const before = listSignature();
  if (
    (await workspace.openList(id)) &&
    list.value?.id === id &&
    isOwner.value &&
    liveUpdates.value &&
    before !== listSignature()
  ) {
    liveUpdateMessage.value = t("shopping.liveUpdated");
  }
}
const visibleFavorites = computed(() =>
  showAllFavorites.value ? favorites.value : favorites.value.slice(0, 6),
);
let guestRefreshTimer: ReturnType<typeof setInterval> | undefined;
const writable = computed(
  () =>
    available.value &&
    !busy.value &&
    !shoppingTransferBusy.value &&
    failure.value !== "uncertain",
);
const canAdd = computed(
  () =>
    writable.value &&
    loaded.value &&
    !list.value?.archived &&
    (list.value !== null || activeLists.value.length === 0),
);
const remaining = computed(
  () =>
    list.value?.items.filter(
      (item) => !item.checked && item.missingAmount !== 0,
    ) ?? [],
);
const checked = computed(
  () => list.value?.items.filter((item) => item.checked) ?? [],
);
const covered = computed(
  () =>
    list.value?.items.filter(
      (item) => !item.checked && item.missingAmount === 0,
    ) ?? [],
);
const { order, placement } = useShoppingDisplay("account");
const groups = computed(() =>
  displayGroups(
    [...remaining.value, ...checked.value],
    order.value,
    placement.value,
    locale.value,
  ),
);
const activeLists = computed(() =>
  lists.value.filter((entry) => !entry.archived),
);
const sharedLists = computed(() =>
  lists.value.filter((entry) => entry.shared || entry.access === "EDITOR"),
);
const privateActiveLists = computed(() =>
  activeLists.value.filter(
    (entry) => !entry.shared && entry.access !== "EDITOR",
  ),
);
const selectedPrivateId = computed(() =>
  privateActiveLists.value.some((entry) => entry.id === list.value?.id)
    ? list.value?.id
    : "",
);
const archivedLists = computed(() =>
  lists.value.filter(
    (entry) => entry.archived && !entry.shared && entry.access !== "EDITOR",
  ),
);
const canFinish = computed(
  () =>
    isOwner.value &&
    !list.value?.archived &&
    (checked.value.some((item) => !item.received) ||
      (!list.value?.keepActive &&
        !remaining.value.length &&
        !!list.value?.items.length)),
);
const finishStatus = ref("");
async function finishShopping() {
  if (!writable.value || !canFinish.value) return;
  if (
    await workspace.finishList(
      sharedPantryAvailable.value ? destination.value : "PERSONAL",
    )
  ) {
    const archived = list.value?.archived;
    finishStatus.value = t(
      archived ? "shopping.completed" : "shopping.received",
    );
    if (archived) {
      workspace.closeList();
      await refresh();
    }
  }
}
const total = computed(() => remaining.value.length + checked.value.length);

function targetFromRoute(): number | null {
  const value = route.query.list;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function refresh(preferRoute = false): Promise<void> {
  const preferred = preferRoute ? targetFromRoute() : list.value?.id;
  if (!(await workspace.loadLists())) return;
  const target =
    lists.value.find((entry) => entry.id === preferred)?.id ??
    preferredShoppingList(lists.value);
  if (target !== undefined) {
    if (!(await workspace.openList(target))) return;
  } else {
    workspace.closeList();
    manageOpen.value = true;
  }
  await workspace.loadFavorites();
}

async function openListed(id: number) {
  if (await workspace.openList(id)) manageOpen.value = false;
}
const hasReceived = computed(() => checked.value.some((item) => item.received));
async function clearReceived() {
  if (await workspace.clearReceived()) confirmClearReceived.value = false;
}

async function selectList(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement;
  const target = Number(select.value);
  if (!writable.value) return;
  if (await workspace.openList(target)) manageOpen.value = false;
}

watch(
  [available, sessionRevision],
  ([value]) => {
    rename.value = "";
    deleting.value = false;
    leaving.value = false;
    joinCode.value = "";
    showAllFavorites.value = false;
    favoriteStatus.value = "";
    finishStatus.value = "";
    composerOpen.value = false;
    manageOpen.value = false;
    destination.value = "PERSONAL";
    if (value) void refresh(true);
  },
  { flush: "post" },
);
watch(
  () => list.value?.id,
  (id, previous) => {
    if (previous != null && id !== previous) composerOpen.value = false;
    confirmClearReceived.value = false;
    destination.value = "PERSONAL";
    if (list.value && !list.value.archived) rememberShoppingList(list.value.id);
    rename.value = list.value?.name ?? "";
    liveUpdateMessage.value = "";
    favoriteStatus.value = "";
    deleting.value = false;
    leaving.value = false;
  },
);
watch(locale, () => {
  if (available.value) void refresh();
});
watch(
  () => route.query.list,
  () => {
    if (available.value) void refresh(true);
  },
);
onMounted(async () => {
  // The immediate check also supports direct links to a shopping list.
  await hints.refresh();
  checkingAvailability.value = false;
  if (available.value && !loaded.value && !busy.value) void refresh(true);
  // Never interrupt an open edit form to poll changes from another shopper.
  guestRefreshTimer = setInterval(() => {
    if (
      writable.value &&
      list.value &&
      document.visibilityState === "visible" &&
      !document.querySelector(".shopping-edit-form") &&
      !document.activeElement?.closest(".manual-item, form")
    ) {
      void pollList();
    }
  }, 8000);
});
onUnmounted(() => clearInterval(guestRefreshTimer));

async function createList(): Promise<boolean> {
  const created = await workspace.createList(
    defaultShoppingListName(t("shopping.defaultListName"), lists.value),
  );
  if (created && list.value) rememberShoppingList(list.value.id);
  return created;
}

async function create(): Promise<void> {
  if (!writable.value || !loaded.value) return;
  const release = startShoppingTransfer();
  if (!release) return;
  let created = false;
  try {
    created = await createList();
  } finally {
    release();
  }
  if (created) {
    manageOpen.value = false;
    await openComposer();
  }
}

async function ensureList(): Promise<boolean> {
  if (list.value !== null) return true;
  // Do not create a replacement for a known list that failed to load.
  return loaded.value && activeLists.value.length === 0 && createList();
}
async function renameCurrent(): Promise<void> {
  if (!writable.value || !rename.value.trim()) return;
  await workspace.renameList(rename.value.trim());
}
async function deleteCurrent(): Promise<void> {
  if (!writable.value) return;
  if (await workspace.deleteList()) {
    deleting.value = false;
    await refresh();
  }
}
async function joinList(): Promise<void> {
  if (!writable.value || !validJoinCode.value) return;
  const acceptedId = await workspace.acceptInvite(joinCode.value);
  if (acceptedId === null) return;
  joinCode.value = "";
  if ((await workspace.loadLists()) && (await workspace.openList(acceptedId)))
    manageOpen.value = false;
}
async function leaveCurrent(): Promise<void> {
  if (!writable.value || isOwner.value) return;
  if (await workspace.leaveList()) {
    leaving.value = false;
    await refresh();
  }
}
async function addItem(item: ShoppingItemInput): Promise<boolean> {
  if (!canAdd.value) return false;
  const release = startShoppingTransfer();
  if (!release) return false;
  try {
    if (!(await ensureList()) || !list.value) return false;
    return await workspace.addItems(list.value.id, [item]);
  } finally {
    release();
  }
}
function favoriteQuantity(item: ShoppingFavorite): string {
  if (item.amount === null || item.unit === null)
    return item.quantityText ?? "";
  const scaled =
    item.amount >= 1000 && (item.unit === "G" || item.unit === "ML");
  const unit = scaled ? (item.unit === "G" ? "KG" : "L") : item.unit;
  const amount = new Intl.NumberFormat(locale.value, {
    maximumFractionDigits: 3,
  }).format(scaled ? item.amount / 1000 : item.amount);
  return amount + " " + t(unitKeys[unit]);
}
async function reuseFavorite(item: ShoppingFavorite): Promise<void> {
  favoriteStatus.value = "";
  if (!canAdd.value) return;
  const release = startShoppingTransfer();
  if (!release) return;
  try {
    if ((await ensureList()) && (await workspace.addFavorite(item.id))) {
      favoriteStatus.value = t("shopping.favorites.added", { name: item.name });
    }
  } finally {
    release();
  }
}
</script>

<template>
  <div class="shopping-page">
    <header v-if="!list" class="shopping-title">
      <div>
        <h1>{{ t("pages.shopping.title") }}</h1>
        <p>{{ t("shopping.intro") }}</p>
      </div>
      <RouterLink class="btn btn-secondary" :to="{ name: 'archive' }">{{
        t("shopping.fromRecipes")
      }}</RouterLink>
    </header>
    <p v-if="writesBlocked" role="status">{{ t("shopping.offline") }}</p>
    <p v-else-if="!available && checkingAvailability" role="status">
      {{ t("status.loading") }}
    </p>
    <p v-else-if="!available" role="status">{{ t("shopping.unavailable") }}</p>
    <template v-else>
      <div v-if="failure" class="shopping-alert" role="alert">
        <p>{{ t(failureKeys[failure]) }}</p>
        <button
          type="button"
          class="btn-secondary"
          :disabled="busy"
          @click="refresh()"
        >
          {{ t("shopping.reload") }}
        </button>
      </div>
      <p v-if="!loaded && busy" role="status">{{ t("status.loading") }}</p>
      <p v-if="loaded && busy && list === null" role="status">
        {{ t("status.loading") }}
      </p>
      <p v-if="finishStatus" role="status" class="shopping-empty">
        {{ finishStatus }}
      </p>
      <details
        v-if="loaded"
        class="shopping-lists surface"
        :aria-label="t('shopping.yourLists')"
        :open="manageOpen"
        @toggle="manageOpen = ($event.target as HTMLDetailsElement).open"
      >
        <summary>{{ t("shopping.manageLists") }}</summary>
        <div class="list-controls">
          <label v-if="privateActiveLists.length" for="shopping-list-select">{{
            t("shopping.members.privateLists")
          }}</label>
          <div class="list-selection">
            <select
              v-if="privateActiveLists.length"
              id="shopping-list-select"
              :value="selectedPrivateId"
              :disabled="!writable"
              @change="selectList"
            >
              <option value="" disabled>
                {{ t("shopping.targetList") }}
              </option>
              <option
                v-for="entry in privateActiveLists"
                :key="entry.id"
                :value="entry.id"
              >
                {{ entry.name }}
              </option>
            </select>
            <p v-else class="no-active-list">
              {{ t("shopping.members.noPersonalLists") }}
            </p>
            <button
              type="button"
              class="btn-secondary"
              :disabled="!writable"
              @click="create"
            >
              <AppIcon name="plus" :size="18" /> {{ t("shopping.newList") }}
            </button>
          </div>
        </div>
        <section
          v-if="sharedLists.length"
          class="shared-list-section"
          :aria-label="t('shopping.members.sharedLists')"
        >
          <h2>{{ t("shopping.members.sharedLists") }}</h2>
          <ul class="archive-lists">
            <li v-for="entry in sharedLists" :key="entry.id">
              <button
                type="button"
                class="btn-secondary shared-list-button"
                :aria-pressed="list?.id === entry.id"
                :disabled="!writable"
                @click="openListed(entry.id)"
              >
                {{ entry.name }}
                <small v-if="entry.archived">{{
                  t("shopping.archived")
                }}</small>
              </button>
            </li>
          </ul>
        </section>
        <details>
          <summary>{{ t("shopping.generalSettings") }}</summary>
          <ShoppingDisplayOptions
            v-model:order="order"
            v-model:placement="placement"
          />
          <label class="live-updates-toggle"
            ><input v-model="liveUpdates" type="checkbox" />
            {{ t("shopping.liveUpdates") }}</label
          >
          <details class="join-list">
            <summary>{{ t("shopping.members.joinTitle") }}</summary>
            <p>{{ t("shopping.members.joinHint") }}</p>
            <form class="new-list-form" @submit.prevent="joinList">
              <label for="shopping-join-code">{{
                t("shopping.members.code")
              }}</label>
              <input
                id="shopping-join-code"
                v-model="joinCode"
                type="text"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                maxlength="43"
                :disabled="!writable"
                required
              />
              <button type="submit" :disabled="!writable || !validJoinCode">
                {{ t("shopping.members.accept") }}
              </button>
            </form>
          </details>
        </details>
        <div class="shopping-management-links">
          <RouterLink class="btn-secondary" :to="{ name: 'archive' }">{{
            t("shopping.fromRecipes")
          }}</RouterLink>
          <RouterLink
            v-if="hints.visible('household')"
            class="btn-secondary"
            :to="{ name: 'household' }"
            >{{ t("household.title") }}</RouterLink
          >
        </div>
        <details v-if="archivedLists.length" class="join-list">
          <summary>
            {{ t("shopping.archive", { count: archivedLists.length }) }}
          </summary>
          <ul class="archive-lists">
            <li v-for="entry in archivedLists" :key="entry.id">
              <button
                type="button"
                class="btn-secondary"
                :disabled="!writable"
                @click="openListed(entry.id)"
              >
                {{ entry.name }}
              </button>
            </li>
          </ul>
        </details>
      </details>
      <template v-if="list">
        <section
          class="shopping-progress surface"
          :aria-label="t('shopping.progress')"
        >
          <div>
            <h1>{{ list.name }}</h1>
            <p v-if="!isOwner">{{ t("shopping.members.editor") }}</p>
            <p>
              {{
                list.archived
                  ? t("shopping.archived")
                  : t("shopping.remaining", { count: remaining.length })
              }}
            </p>
          </div>
          <button
            type="button"
            class="btn-secondary"
            :disabled="!writable"
            @click="refresh()"
          >
            {{ t("shopping.reload") }}
          </button>
          <progress
            v-if="total"
            :value="checked.length"
            :max="total"
            :aria-label="
              t('shopping.progressLabel', { bought: checked.length, total })
            "
          />
          <button
            v-if="list.archived"
            type="button"
            class="btn-secondary finish-shopping"
            @click="
              workspace.closeList();
              refresh();
            "
          >
            {{ t("shopping.backToActive") }}
          </button>
          <p v-if="liveUpdateMessage" role="status" class="finish-hint">
            {{ liveUpdateMessage }}
          </p>
          <details v-if="isOwner" :key="list.id" class="list-options">
            <summary>{{ t("shopping.listOptions") }}</summary>
            <form class="rename-form" @submit.prevent="renameCurrent">
              <label for="shopping-rename">{{ t("shopping.listName") }}</label>
              <input
                id="shopping-rename"
                v-model="rename"
                maxlength="100"
                :disabled="!writable"
              />
              <button
                type="submit"
                class="btn-secondary"
                :disabled="!writable || !rename.trim()"
              >
                {{ t("shopping.save") }}
              </button>
            </form>
            <button
              v-if="!deleting"
              type="button"
              class="btn-secondary destructive"
              :disabled="!writable"
              @click="deleting = true"
            >
              {{ t("shopping.deleteList") }}
            </button>
            <div v-else class="delete-confirm">
              <p>{{ t("shopping.confirmDeleteList", { name: list.name }) }}</p>
              <button
                type="button"
                class="btn-secondary"
                :disabled="!writable"
                @click="deleting = false"
              >
                {{ t("shopping.cancel") }}
              </button>
              <button
                type="button"
                class="destructive"
                :disabled="!writable"
                @click="deleteCurrent"
              >
                {{ t("shopping.deleteList") }}
              </button>
            </div>
            <label v-if="!list.archived" class="retention-toggle">
              <input
                type="checkbox"
                :checked="!!list.keepActive"
                :disabled="!writable"
                @change="
                  workspace.setRetention(
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              {{ t("shopping.keepActive") }}
            </label>
            <p v-if="!list.archived" class="finish-hint">
              {{ t("shopping.keepActiveHint") }}
            </p>
            <ShoppingMemberPanel
              :key="'member-' + list.id"
              :workspace="workspace"
              :disabled="!writable"
              :household="hints.visible('household')"
              :archived="!!list.archived"
              :list-name="list.name"
            />
            <ShoppingGuestShare
              v-if="!list.archived"
              :key="'guest-' + list.id"
              :list-id="list.id"
              :enabled="hints.visible('shopping-guest')"
              :disabled="!writable"
            />
          </details>
          <details v-else :key="list.id" class="list-options">
            <summary>{{ t("shopping.listOptions") }}</summary>
            <button
              v-if="!leaving"
              type="button"
              class="btn-secondary"
              :disabled="!writable"
              @click="leaving = true"
            >
              {{ t("shopping.members.leave") }}
            </button>
            <div v-else class="delete-confirm">
              <p>{{ t("shopping.members.leaveHint") }}</p>
              <button
                type="button"
                class="btn-secondary"
                :disabled="!writable"
                @click="leaving = false"
              >
                {{ t("shopping.cancel") }}
              </button>
              <button type="button" :disabled="!writable" @click="leaveCurrent">
                {{ t("shopping.members.confirmLeave") }}
              </button>
            </div>
          </details>
        </section>
      </template>
      <ShoppingFinishAction
        v-if="canFinish && !remaining.length"
        v-model="destination"
        :disabled="!writable"
        :shared-available="sharedPantryAvailable"
        @finish="finishShopping"
      />
      <template v-if="list">
        <p v-if="!list.items.length" class="shopping-empty">
          {{ t("shopping.empty") }}
        </p>
        <p
          v-else-if="!remaining.length && !canFinish"
          class="shopping-empty"
          role="status"
        >
          {{ t("shopping.allDone") }}
        </p>
        <div v-if="groups.length" class="shopping-aisle surface compact-aisles">
          <component
            :is="group.collapsed ? 'details' : 'section'"
            v-for="group in groups"
            :key="group.key"
            class="compact-aisle"
          >
            <component
              :is="group.collapsed ? 'summary' : 'h2'"
              v-if="group.category || group.bought"
            >
              {{
                group.bought
                  ? t("shopping.bought")
                  : t(categoryKeys[group.category!])
              }}
              <span>{{ group.items.length }}</span>
            </component>
            <ul>
              <ShoppingRow
                v-for="item in group.items"
                :key="item.id"
                :item="item"
                :disabled="!writable || !!list.archived || !!item.received"
                :favorite="!!workspace.favoriteFor(item)"
                :favorites-ready="favoritesLoaded"
                @favorite="workspace.toggleFavorite(item)"
                @check="workspace.setChecked(item.id, $event)"
                @edit="workspace.editItem(item.id, $event)"
                @remove="workspace.deleteItem(item.id)"
              />
            </ul>
          </component>
        </div>
        <details
          v-if="covered.length"
          class="shopping-aisle covered-aisle surface"
        >
          <summary>
            {{ t("shopping.coveredGroup", { count: covered.length }) }}
          </summary>
          <p>{{ t("shopping.coveredHint") }}</p>
          <ul>
            <ShoppingRow
              v-for="item in covered"
              :key="item.id"
              :item="item"
              :disabled="!writable || !!list.archived || !!item.received"
              :favorite="!!workspace.favoriteFor(item)"
              :favorites-ready="favoritesLoaded"
              @favorite="workspace.toggleFavorite(item)"
              @check="workspace.setChecked(item.id, $event)"
              @edit="workspace.editItem(item.id, $event)"
              @remove="workspace.deleteItem(item.id)"
            />
          </ul>
        </details>
      </template>
      <ShoppingFinishAction
        v-if="canFinish && remaining.length"
        v-model="destination"
        :disabled="!writable"
        :shared-available="sharedPantryAvailable"
        @finish="finishShopping"
      />
      <div
        v-if="isOwner && list?.keepActive && !list.archived && hasReceived"
        class="received-actions"
      >
        <button
          v-if="!confirmClearReceived"
          type="button"
          class="btn-secondary"
          :disabled="!writable"
          @click="confirmClearReceived = true"
        >
          {{ t("shopping.clearReceived") }}
        </button>
        <template v-else>
          <p>{{ t("shopping.clearReceivedHint") }}</p>
          <button
            type="button"
            class="btn-secondary"
            @click="confirmClearReceived = false"
          >
            {{ t("shopping.cancel") }}
          </button>
          <button type="button" :disabled="!writable" @click="clearReceived">
            {{ t("shopping.clearReceived") }}
          </button>
        </template>
      </div>
      <template v-if="loaded && !list?.archived">
        <div
          v-if="!list || composerOpen || !list.items.length"
          class="shopping-composer"
          :class="{
            'shopping-composer--open':
              list && list.items.length && composerOpen,
          }"
        >
          <button
            v-if="list?.items.length && composerOpen"
            type="button"
            class="btn-secondary composer-close"
            :aria-label="t('shopping.closeComposer')"
            @click="closeComposer"
          >
            <AppIcon name="x" :size="20" />
          </button>
          <ManualShoppingItem
            :key="list?.id ?? 'new'"
            :disabled="!canAdd"
            :add="addItem"
          />
        </div>
        <button
          v-if="list?.items.length && !composerOpen"
          id="shopping-add-trigger"
          class="floating-add"
          type="button"
          :aria-label="t('shopping.quickAdd')"
          :disabled="!canAdd"
          @click="openComposer"
        >
          <AppIcon name="plus" :size="26" /><span>{{
            t("shopping.quickAdd")
          }}</span>
        </button>
      </template>
      <section
        v-if="favoritesLoaded && favorites.length && !list?.archived"
        class="shopping-favorites surface"
        :aria-label="t('shopping.favorites.title')"
      >
        <h2>{{ t("shopping.favorites.title") }}</h2>
        <p v-if="!favorites.length">{{ t("shopping.favorites.empty") }}</p>
        <template v-else>
          <ul>
            <li v-for="favorite in visibleFavorites" :key="favorite.id">
              <button
                type="button"
                class="btn-secondary favorite-add"
                :disabled="!canAdd"
                :aria-label="
                  t('shopping.favorites.addFor', { name: favorite.name })
                "
                @click="reuseFavorite(favorite)"
              >
                <AppIcon name="plus" :size="18" />
                <span
                  ><strong>{{ favorite.name }}</strong
                  ><small v-if="favoriteQuantity(favorite)">{{
                    favoriteQuantity(favorite)
                  }}</small></span
                >
              </button>
              <button
                type="button"
                class="btn-secondary favorite-unstar"
                :disabled="!writable"
                :aria-label="
                  t('shopping.favorites.unstarFor', { name: favorite.name })
                "
                :title="
                  t('shopping.favorites.unstarFor', { name: favorite.name })
                "
                @click="workspace.unstarFavorite(favorite.id)"
              >
                <span aria-hidden="true">{{ "★" }}</span>
              </button>
            </li>
          </ul>
          <button
            v-if="canExpandFavorites"
            type="button"
            class="btn-secondary favorite-expand"
            :aria-expanded="showAllFavorites"
            @click="showAllFavorites = !showAllFavorites"
          >
            {{
              t(
                showAllFavorites
                  ? "shopping.favorites.showLess"
                  : "shopping.favorites.showAll",
                { count: favorites.length },
              )
            }}
          </button>
        </template>
        <p v-if="favoriteStatus" role="status">{{ favoriteStatus }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.shopping-page {
  display: grid;
  gap: var(--space-2);
  width: min(100%, 46rem);
  padding-bottom: 4.5rem;
  margin-inline: auto;
}
.shopping-title {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
}
.shopping-title h1,
.shopping-title p,
.shopping-progress h1,
.shopping-progress p {
  margin: 0;
  overflow-wrap: anywhere;
}
.shopping-title p {
  color: var(--text-muted);
}
.shopping-title a {
  min-height: 44px;
  margin: 0;
}
.shopping-page > .surface,
.shopping-page .shopping-progress,
.shopping-page .shopping-aisle,
.shopping-page .shopping-favorites {
  margin: 0;
}
.shopping-lists,
.shopping-progress,
.shopping-aisle {
  padding: var(--space-2);
  border-radius: 12px;
}
.shared-list-section h2 {
  margin: 0;
  font-size: 1rem;
}
.shared-list-button {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
  width: 100%;
  text-align: left;
}
.shared-list-button[aria-pressed="true"] {
  border-color: var(--violet);
  font-weight: 700;
}
.list-options > :not(summary) {
  margin-top: var(--space-2);
}
.shopping-lists {
  margin: 0;
  display: block;
  gap: var(--space-2);
}
.shopping-lists[open] > :not(summary) {
  margin-top: var(--space-2);
}
.shopping-management-links,
.retention-toggle,
.received-actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  flex-wrap: wrap;
}
.retention-toggle input {
  min-height: 24px;
  width: 24px;
}
.received-actions p {
  flex: 1 0 100%;
  margin: 0;
}
.list-controls {
  display: grid;
  gap: 4px;
}
.shopping-lists label,
.rename-form label {
  font-weight: 600;
}
.list-selection {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}
.no-active-list {
  flex: 1 1 9rem;
  margin: 0;
  align-self: center;
  color: var(--text-muted);
}
.list-selection select {
  flex: 1 1 9rem;
}
.list-selection button {
  display: inline-flex;
  gap: 5px;
  align-items: center;
}
.shopping-lists button,
.shopping-progress button,
.shopping-alert button {
  min-height: 44px;
  margin: 0;
}
.shopping-page input,
.shopping-page select {
  min-width: 0;
  min-height: 44px;
  max-width: 100%;
  background: var(--surface);
  color: inherit;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px;
  font: inherit;
}
.new-list-form,
.rename-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 5px;
}
.new-list-form label,
.rename-form label {
  grid-column: 1/-1;
}
.shopping-progress {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;
}
.shopping-progress h1 {
  font-size: 1.4rem;
}
.shopping-progress progress {
  grid-column: 1/-1;
  width: 100%;
  accent-color: var(--violet);
  height: 6px;
}
.list-options {
  grid-column: 1/-1;
}
.join-list summary,
.list-options summary,
.covered-aisle summary {
  min-height: 44px;
  align-content: center;
  cursor: pointer;
  font-weight: 600;
}
.join-list p {
  margin: 0 0 var(--space-1);
  color: var(--text-muted);
}
.list-options form {
  margin-bottom: var(--space-2);
}
.delete-confirm {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.delete-confirm p {
  flex: 1 0 100%;
}
.destructive {
  color: var(--danger);
  border-color: var(--danger);
  background: var(--surface);
}
.shopping-favorites {
  min-width: 0;
  padding: var(--space-3);
  border-radius: 12px;
}
.shopping-favorites h2 {
  margin: 0;
  font-size: 1.125rem;
}
.shopping-favorites p {
  margin: var(--space-1) 0 0;
  color: var(--text-muted);
}
.shopping-favorites ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: var(--space-2) 0 0;
  padding: 0;
}
.shopping-favorites li {
  list-style: none;
  display: flex;
  align-items: stretch;
  min-width: 0;
  max-width: 100%;
}
.favorite-add,
.favorite-unstar,
.favorite-expand {
  min-height: 44px;
  margin: 0;
}
.favorite-add {
  display: flex;
  align-items: center;
  gap: 5px;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  border-radius: 12px 0 0 12px;
}
.favorite-add svg {
  flex-shrink: 0;
}
.favorite-add span {
  display: grid;
  min-width: 0;
}
.favorite-add small {
  color: var(--text-muted);
}
.favorite-unstar {
  min-width: 44px;
  padding-inline: 8px;
  border-left: 0;
  border-radius: 0 12px 12px 0;
  font-size: 1.25rem;
  color: var(--violet);
}
.favorite-expand {
  margin-top: var(--space-2);
}
.compact-aisle + .compact-aisle {
  margin-top: 6px;
  border-top: 1px solid var(--border);
  padding-top: 6px;
}
.compact-aisle summary {
  min-height: 44px;
  align-content: center;
  cursor: pointer;
  font-weight: 600;
}
.finish-shopping,
.live-updates-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.live-updates-toggle input {
  min-height: 24px;
  width: 24px;
}
.finish-hint {
  grid-column: 1/-1;
}
.finish-shopping {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
}
.live-updates-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.live-updates-toggle input {
  min-height: 24px;
  width: 24px;
}
.finish-hint {
  font-size: 0.85rem;
  color: var(--text-muted);
}
.shopping-lists summary {
  cursor: pointer;
  min-height: 44px;
  align-content: center;
  font-weight: 600;
}
.archive-lists {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 4px;
}
.shopping-aisle h2 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0;
  font-size: 1.125rem;
}
.shopping-aisle h2 span {
  color: var(--text-muted);
  font-weight: 400;
}
.shopping-aisle ul {
  display: grid;
  margin: var(--space-1) 0 0;
  padding: 0;
}
.shopping-aisle p {
  margin: var(--space-1) 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}
.shopping-empty {
  margin: 0;
  padding: var(--space-2);
  text-align: center;
  color: var(--text-muted);
}
.shopping-alert {
  border: 1px solid var(--danger);
  border-radius: 12px;
  padding: var(--space-3);
}
.shopping-alert p {
  margin: 0 0 var(--space-2);
}
/* The list stays the main surface. The quick composer is an explicitly opened dock. */
.shopping-composer {
  min-width: 0;
}
.shopping-composer :deep(.manual-item) {
  margin: 0;
}
.shopping-composer--open {
  position: fixed;
  z-index: 20;
  right: var(--space-3);
  bottom: calc(var(--bottom-nav) + var(--space-2));
  width: min(calc(100% - 2 * var(--space-3)), 32rem);
  max-height: min(60dvh, 30rem);
  overflow: auto;
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-card);
}
.composer-close {
  margin: 0 0 var(--space-1) auto;
  display: flex;
  min-width: 44px;
  min-height: 44px;
  align-items: center;
  justify-content: center;
}
.floating-add {
  position: fixed;
  z-index: 19;
  bottom: calc(var(--bottom-nav) + var(--space-3));
  right: var(--space-3);
  border-radius: 999px;
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  box-shadow: var(--shadow-card);
  margin: 0;
}
@media (max-width: 600px) {
  .floating-add {
    width: 56px;
    padding: 0;
  }
  .floating-add span {
    display: none;
  }
  .shopping-page {
    padding-bottom: 4.5rem;
  }
}
@media (max-width: 360px) {
  .new-list-form,
  .rename-form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { alertText } from "../../i18n";
import { useKeptFilter } from "../../matching/useKeptFilter";
import { useArchiveMatching } from "../../matching/useMatching";
import { takeNotice } from "../../notice";
import OfflineHint from "../../offline/OfflineHint.vue";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";

const { t, locale } = useI18n();
const notice = takeNotice();
const {
  items,
  visible,
  loading,
  archiveEmpty,
  fullyMatchingOnly,
  noFullMatch,
  failure,
  offlineSince,
  load,
} = useArchiveMatching();
useKeptFilter(fullyMatchingOnly);
useOfflineCopy(() => offlineSince.value);
onMounted(load);
// Catalog names come in the UI language: reload them after a language switch (#180).
watch(locale, () => void load());
// Back online: reload, so the banner and the list follow the connection (US-30).
onUnmounted(onReconnect(load));
// Without recipes (e.g. the archive could not be loaded) there is nothing to list or filter.
const hasRecipes = computed(() => items.value.length !== 0);
// Without the pantry the filter cannot work, so it is disabled.
const pantryUnknown = computed(() => failure.value !== null);
// A kept filter has no effect without the pantry, so "all" is shown as selected then.
const filterActive = computed(
  () =>
    fullyMatchingOnly.value &&
    items.value.every((item) => item.missingCount !== null),
);
const fullCount = computed(
  () => items.value.filter((item) => item.missingCount === 0).length,
);

// Without the pantry nothing is known about full matches, so no count is claimed.
const fullLabel = computed(() =>
  pantryUnknown.value
    ? t("recipes.archive.filterFullNoCount")
    : t("recipes.archive.filterFull", { count: fullCount.value }),
);

type Item = (typeof items.value)[number];

function toRecipe(id: number) {
  return { name: "recipe", params: { id } };
}

function badgeClass(item: Item): string[] {
  return ["badge", item.missingCount === 0 ? "badge-ok" : "badge-missing"];
}

function badgeText(item: Item): string {
  return item.missingCount === 0
    ? t("matching.allThereBadge")
    : t("matching.missingCount", { count: item.missingCount ?? 0 });
}

/** The card names at most two missing ingredients; the rest is only counted. */
const NAMED_ON_CARD = 2;

function missingNames(item: Item): string[] {
  return item.missingIngredients.slice(0, NAMED_ON_CARD).map((i) => i.name);
}

/** Longer names keep a minimum width when shortened, so each stays recognisable. */
function nameClass(name: string): string[] {
  return ["missing-name", name.length > 5 ? "missing-name--long" : ""];
}

function unnamedCount(item: Item): number {
  return Math.max(item.missingIngredients.length - NAMED_ON_CARD, 0);
}

function ingredientCountText(item: Item): string {
  const count = item.recipe.ingredients.length;
  return t("recipes.archive.ingredientCount", { count });
}
</script>

<template>
  <h1>{{ t("pages.archive.title") }}</h1>
  <p v-if="notice" role="status">{{ t(notice) }}</p>
  <OfflineHint v-if="writesBlocked">
    {{ t("offline.archiveBlocked") }}
  </OfflineHint>
  <p v-else>
    <RouterLink class="cta" :to="{ name: 'recipe-create' }">{{
      t("recipes.archive.create")
    }}</RouterLink>
  </p>
  <p v-if="alertText(failure)" role="alert">{{ alertText(failure) }}</p>
  <template v-if="failure?.kind === 'offline' && !hasRecipes">
    <p>{{ t("offline.nothingStored") }}</p>
    <p v-if="!loading">
      <button type="button" @click="load">{{ t("status.retry") }}</button>
    </p>
  </template>
  <p v-if="loading" role="status">{{ t("recipes.archive.loading") }}</p>
  <p v-else-if="archiveEmpty">{{ t("recipes.archive.empty") }}</p>
  <template v-else-if="hasRecipes">
    <div
      class="toggle"
      role="group"
      :aria-label="t('recipes.archive.filterLabel')"
    >
      <button
        type="button"
        :aria-pressed="!filterActive"
        @click="fullyMatchingOnly = false"
      >
        {{ t("recipes.archive.filterAll", { count: items.length }) }}
      </button>
      <button
        type="button"
        :aria-pressed="filterActive"
        :disabled="pantryUnknown"
        @click="fullyMatchingOnly = true"
      >
        {{ fullLabel }}
      </button>
    </div>
    <div v-if="noFullMatch" role="status">
      <p>{{ t("matching.noFullMatch") }}</p>
      <button type="button" @click="fullyMatchingOnly = false">
        {{ t("recipes.archive.clearFilter") }}
      </button>
    </div>
    <ul class="cards">
      <li v-for="item in visible" :key="item.recipe.id" class="card">
        <!-- The break opportunity lets a long first word move below the badge as a whole. -->
        <RouterLink class="card-link" :to="toRecipe(item.recipe.id)"
          ><wbr />{{ item.recipe.name }}</RouterLink
        >
        <span v-if="item.missingCount !== null" :class="badgeClass(item)">{{
          badgeText(item)
        }}</span>
        <i18n-t
          v-if="item.missingCount"
          keypath="recipes.archive.missingList"
          tag="span"
          class="secondary missing-line"
          scope="global"
        >
          <template #names>
            <span class="missing-names"
              ><template v-for="(name, index) in missingNames(item)" :key="name"
                ><span v-if="index" class="missing-separator">{{ ", " }}</span
                ><span :class="nameClass(name)">{{ name }}</span></template
              ></span
            ><span v-if="unnamedCount(item)" class="missing-rest">{{
              " " +
              t("recipes.archive.missingMore", { count: unnamedCount(item) })
            }}</span>
          </template>
        </i18n-t>
        <!-- Without the pantry nothing is known about missing ingredients. -->
        <span v-else-if="item.missingCount === null" class="secondary">{{
          ingredientCountText(item)
        }}</span>
      </li>
    </ul>
  </template>
</template>

<style scoped>
.cta {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 var(--space-3);
  border-radius: var(--radius);
  background: var(--violet);
  color: #fff;
  font-weight: 700;
  text-decoration: none;
}
.cta:hover {
  background: var(--violet-dark);
}
.toggle {
  display: flex;
  margin-bottom: var(--space-3);
}
.toggle button {
  flex: 1;
  margin: 0;
  border-radius: 0;
}
.toggle button:first-child {
  border-radius: var(--radius) 0 0 var(--radius);
}
.toggle button:last-child {
  border-radius: 0 var(--radius) var(--radius) 0;
}
.toggle button[aria-pressed="true"] {
  background: var(--violet);
  color: #fff;
}
.cards {
  display: grid;
  /* A long word breaks instead of widening the column (#101). */
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.card {
  container-type: inline-size;
  position: relative;
  padding: 0;
  border: 1px solid #ece4ee;
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-card);
}
.card-link {
  display: block;
  min-height: 44px;
  /* The bottom space keeps a name of several lines apart from the line below. */
  padding: 0.6rem var(--space-3) 0.4rem;
  color: var(--text);
  font-weight: 700;
  text-decoration: none;
}
/* Keeps the first line free for the badge. A word that does not fit beside it starts below
   and has the whole width, instead of breaking. */
.card-link::before {
  content: "";
  float: right;
  width: 7rem;
  height: 1lh;
}
/* The whole card is the click target of the one link. */
.card-link::after {
  content: "";
  position: absolute;
  inset: 0;
}
.badge {
  position: absolute;
  top: 0.7rem;
  right: var(--space-3);
  padding: 0.1rem 0.6rem;
  border-radius: 1rem;
  font-size: 0.85rem;
  font-weight: 700;
  pointer-events: none;
}
.badge-ok {
  background: #e3f1cc;
  color: #2f5a0a;
}
.badge-missing {
  background: #fbe3c7;
  color: #5a3300;
}
.secondary {
  display: block;
  padding: 0 var(--space-3) var(--space-2);
  color: var(--text-muted);
  pointer-events: none;
}
/* One line: long names are shortened, "+n" stays. */
.missing-line {
  display: flex;
  align-items: baseline;
  white-space: pre;
  /* No extra leading: the text and the boxes of the shortened parts share one top edge. */
  line-height: normal;
}
.missing-names {
  display: flex;
  align-items: baseline;
  min-width: 0;
  overflow: hidden;
}
/* Each name is shortened on its own, so a long first one does not hide the second. */
.missing-name {
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.missing-name--long {
  min-width: 3.5em;
}
.missing-separator {
  flex: none;
}
.missing-rest {
  flex: none;
  font-weight: 700;
}
/* Narrow cards (320 px screens): the chip stays at the right of the first title line (#172).
   The title keeps that room free on every line, so a long first word starts on the first
   line and breaks there instead of leaving it empty. */
@container (max-width: 19rem) {
  .card-link {
    padding: 0.6rem calc(7rem + min(1rem, 5vw)) 0.4rem min(1rem, 5vw);
  }
  .card-link::before {
    content: none;
  }
  .card-link wbr {
    display: none;
  }
  .badge {
    right: min(1rem, 5vw);
  }
}
/* Very narrow cards (large text, since rem follows the text size): the chip moves below the
   name, which then has the whole width (#101). */
@container (max-width: 15rem) {
  .card-link {
    padding: 0.6rem min(1rem, 5vw) 0.4rem;
  }
  .badge {
    position: static;
    display: inline-block;
    margin: 0 min(1rem, 5vw);
  }
  /* Last element of a complete card: keeps the badge off the lower card edge. */
  .badge:last-child {
    margin-bottom: var(--space-2);
  }
}
/* Very little room, e.g. large text: the names give way so that "+n" stays. */
@container (max-width: 14rem) {
  .missing-name--long {
    min-width: 0;
  }
}
</style>

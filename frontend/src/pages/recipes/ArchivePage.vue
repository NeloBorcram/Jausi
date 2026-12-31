<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useSession, sessionRevision } from "../../account/useSession";
import { useExperiencePathHints } from "../../account/experiencePaths";
import ActionBar from "../../components/ActionBar.vue";
import AppIcon from "../../components/AppIcon.vue";
import HeroCard from "../../components/HeroCard.vue";
import StateCard from "../../components/StateCard.vue";
import StarterCatalog from "./StarterCatalog.vue";
import RecipePublishedPanel from "./RecipePublishedPanel.vue";
import carrotImage from "../../assets/avatars/moehrchen.webp";
import appleImage from "../../assets/figures/apfi.webp";
import bananaImage from "../../assets/figures/banani.webp";
import pearImage from "../../assets/figures/peri.webp";
import sandwichImage from "../../assets/figures/semmi.webp";
import { searchRecipes, splitHighlight } from "../../recipes/searchRecipes";
import { useI18n } from "vue-i18n";
import { alertText } from "../../i18n";
import { useKeptFilter } from "../../matching/useKeptFilter";
import { useArchiveMatching } from "../../matching/useMatching";
import { takeNotice } from "../../notice";
import OfflineHint from "../../offline/OfflineHint.vue";
import { useChipPlacement } from "../../recipes/useChipPlacement";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";

const { t, locale } = useI18n();
const { visible: pathVisible } = useExperiencePathHints();
const route = useRoute();
const search = ref("");
const notice = takeNotice();
const {
  items,
  visible,
  loading,
  archiveEmpty,
  fullyMatchingOnly,
  failure,
  offlineSince,
  pantryIds,
  load,
} = useArchiveMatching();
useKeptFilter(fullyMatchingOnly);
const searching = computed(() => search.value.trim() !== "");
// Search and filter combine: the cards and the pill counts show what both leave.
const found = computed(() => searchRecipes(visible.value, search.value));
const searched = computed(() => searchRecipes(items.value, search.value));
const countText = (n: number) => (n > 99 ? "99+" : String(n));
const noSearchHit = computed(
  () => searching.value && searched.value.length === 0,
);
const cardList = ref<HTMLUListElement | null>(null);
useChipPlacement(cardList, () => visible.value);
useOfflineCopy(() => offlineSince.value);
const session = useSession();
onMounted(() => void load(true));
watch([session.state, session.accountId, sessionRevision], ([state]) => {
  if (state === "signedIn") void load(true);
});
// Catalog names come in the UI language: reload them after a language switch (#180).
watch(locale, () => void load());
// Back online: reload, so the banner and the list follow the connection (US-30).
onUnmounted(onReconnect(load));
// Without recipes (e.g. the archive could not be loaded) there is nothing to list or filter.
const hasRecipes = computed(() => items.value.length !== 0);
const starterCatalogVisible = computed(
  () =>
    !writesBlocked.value &&
    !loading.value &&
    (archiveEmpty.value || hasRecipes.value) &&
    pathVisible("starter-catalog"),
);
const fromCooking = computed(
  () => route.query.cook === "1" && pathVisible("shopping-list"),
);
const cookingJourney = computed(
  () =>
    starterCatalogVisible.value &&
    (fromCooking.value ||
      (route.query.cook === "1" && pathVisible("starter-pantry-matching"))),
);
const emptyArchiveText = computed(() =>
  writesBlocked.value
    ? undefined
    : t(
        pathVisible("starter-catalog")
          ? "recipes.archive.emptyText"
          : "recipes.archive.emptyTextWithoutCatalog",
      ),
);
// Without the pantry the filter cannot work, so it is disabled.
const pantryUnknown = computed(() => failure.value !== null);
// A kept filter has no effect without the pantry, so "all" is shown as selected then.
const filterActive = computed(
  () =>
    fullyMatchingOnly.value &&
    items.value.every((item) => item.missingCount !== null),
);
const noFilteredResult = computed(
  () =>
    filterActive.value &&
    hasRecipes.value &&
    !noSearchHit.value &&
    found.value.length === 0,
);
const fullCount = computed(
  () => searched.value.filter((item) => item.missingCount === 0).length,
);

type Item = (typeof items.value)[number];

function toRecipe(id: number) {
  return {
    name: "recipe",
    params: { id },
  };
}

function badgeClass(item: Item): string[] {
  return ["badge", item.missingCount === 0 ? "badge-ok" : "badge-missing"];
}

function badgeText(item: Item): string {
  return item.missingCount === 0
    ? t("matching.allThereBadge")
    : t("matching.missingCount", { count: item.missingCount ?? 0 });
}

/** A symbol, not language: the same in every locale, hidden from screen readers. */
const CHECK_MARK = "✓ ";

/** The card names at most two missing ingredients; the rest is only counted. */
const NAMED_ON_CARD = 2;

function missingNames(item: Item): string[] {
  return item.missingIngredients.slice(0, NAMED_ON_CARD).map((i) => i.name);
}

/**
 * A shortened name keeps a minimum width so it stays recognisable: 3.5em, but never more
 * than its own text, else a short name gets a gap before the comma. 0.3em per character
 * is below the width of almost every glyph, so the minimum stays inside the text.
 */
function nameStyle(name: string): Record<string, string> {
  return { "--name-length": String(name.length) };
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
  <HeroCard tone="violet" variant="list">
    <template #title>{{ t("pages.archive.title") }}</template>
    <template #subtitle>{{ t("recipes.archive.subtitle") }}</template>
    <template v-if="hasRecipes" #chip>{{
      t("recipes.archive.count", items.length)
    }}</template>
    <template #medallion>
      <img :src="carrotImage" alt="" width="62" height="62" />
    </template>
  </HeroCard>
  <p v-if="notice" role="status">{{ t(notice) }}</p>
  <OfflineHint v-if="writesBlocked">
    {{ t("offline.archiveBlocked") }}
  </OfflineHint>
  <ActionBar
    v-else
    v-model="search"
    class="archive-bar"
    variant="recipes"
    :placeholder="t('recipes.archive.searchPlaceholder')"
    :action-label="t('recipes.archive.create')"
    :short-label="t('recipes.archive.createShort')"
    :long-label="t('recipes.archive.create')"
    :clear-label="t('recipes.archive.clearSearch')"
    :to="{ name: 'recipe-create' }"
  />
  <p
    v-if="
      !writesBlocked &&
      (pathVisible('recipe-import') ||
        pathVisible('recipe-external') ||
        pathVisible('recipe-editorial') ||
        pathVisible('recipe-editor'))
    "
    class="archive-integration"
  >
    <RouterLink
      class="btn btn-secondary"
      :to="{ name: 'recipe-integration' }"
      >{{ t("recipeIntegration.title") }}</RouterLink
    >
  </p>
  <p v-if="alertText(failure)" role="alert">{{ alertText(failure) }}</p>
  <p v-if="failure?.kind === 'error' && !loading">
    <button type="button" class="btn-secondary" @click="load()">
      {{ t("status.retry") }}
    </button>
  </p>
  <StarterCatalog
    v-if="starterCatalogVisible && !hasRecipes"
    :initially-open="route.query.discover === '1'"
    :pantry-ids="pantryIds"
    :variants-enabled="pathVisible('starter-variants')"
    :pantry-matching-enabled="pathVisible('starter-pantry-matching')"
    :open-for-cooking="cookingJourney"
  />
  <RecipePublishedPanel
    v-if="
      starterCatalogVisible && pathVisible('recipe-editorial') && !hasRecipes
    "
  />
  <StateCard
    v-if="failure?.kind === 'offline' && !hasRecipes"
    class="archive-state"
    :figure="pearImage"
    :title="t('offline.nothingStored')"
  >
    <template v-if="!loading" #actions>
      <button type="button" class="btn-secondary" @click="load()">
        {{ t("status.retry") }}
      </button>
    </template>
  </StateCard>
  <p v-if="loading" role="status">{{ t("recipes.archive.loading") }}</p>
  <StateCard
    v-else-if="archiveEmpty"
    class="archive-state"
    :figure="sandwichImage"
    :title="t('recipes.archive.empty')"
    :text="emptyArchiveText"
  >
    <template v-if="!writesBlocked" #actions>
      <RouterLink class="btn-primary" :to="{ name: 'recipe-create' }">{{
        t("recipes.archive.emptyAction")
      }}</RouterLink>
    </template>
  </StateCard>
  <template v-else-if="hasRecipes">
    <div
      class="filter-pills archive-filters"
      role="group"
      :aria-label="t('recipes.archive.filterLabel')"
    >
      <button
        type="button"
        class="filter-pills__pill"
        :aria-pressed="!filterActive"
        @click="fullyMatchingOnly = false"
      >
        <AppIcon
          name="check"
          :size="18"
          :class="{ 'archive-check-hidden': filterActive }"
        />
        {{ t("recipes.archive.filterAllName") }}
        <span class="filter-pills__count">{{
          countText(searched.length)
        }}</span>
      </button>
      <button
        type="button"
        class="filter-pills__pill"
        :aria-pressed="filterActive"
        :disabled="pantryUnknown"
        @click="fullyMatchingOnly = true"
      >
        <AppIcon
          name="check"
          :size="18"
          :class="{ 'archive-check-hidden': !filterActive }"
        />
        {{ t("recipes.archive.filterFullName") }}
        <span v-if="!pantryUnknown" class="filter-pills__count">{{
          countText(fullCount)
        }}</span>
      </button>
    </div>
    <i18n-t
      v-if="searching && !noSearchHit"
      keypath="recipes.archive.results"
      tag="p"
      role="status"
      class="archive-results"
      scope="global"
      :plural="found.length"
    >
      <template #count
        ><strong>{{ found.length }}</strong></template
      >
      <template #query>{{ search.trim() }}</template>
    </i18n-t>
    <StateCard
      v-if="noSearchHit"
      info
      :figure="appleImage"
      :title="t('recipes.archive.noMatchTitle')"
      :text="t('recipes.archive.noMatchFor', { query: search.trim() })"
    >
      <template #actions>
        <button type="button" class="btn-secondary" @click="search = ''">
          {{ t("recipes.archive.resetSearch") }}
        </button>
      </template>
    </StateCard>
    <StateCard
      v-if="noFilteredResult"
      class="archive-state"
      info
      :figure="bananaImage"
      :title="t('matching.noFullMatch')"
      :text="t('matching.noFullMatchText')"
    >
      <template #actions>
        <button
          type="button"
          class="btn-secondary"
          @click="fullyMatchingOnly = false"
        >
          {{ t("recipes.archive.clearFilter") }}
        </button>
      </template>
    </StateCard>
    <ul ref="cardList" class="cards">
      <li v-for="item in found" :key="item.recipe.id" class="card">
        <!-- The break opportunity lets a long first word move below the reserved space while
             it is measured (useChipPlacement). -->
        <RouterLink class="card-link" :to="toRecipe(item.recipe.id)"
          ><wbr /><template
            v-for="(part, i) in splitHighlight(item.recipe.name, search)"
            :key="i"
            ><mark v-if="part.hit" class="archive-mark">{{ part.text }}</mark
            ><template v-else>{{ part.text }}</template></template
          ></RouterLink
        >
        <span class="card-arrow" aria-hidden="true"
          ><AppIcon name="chevron-right" :size="22"
        /></span>
        <!-- The check mark is decoration: the name of the badge is its text alone. -->
        <span v-if="item.missingCount !== null" :class="badgeClass(item)"
          ><span v-if="item.missingCount === 0" aria-hidden="true">{{
            CHECK_MARK
          }}</span
          >{{ badgeText(item) }}</span
        >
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
                ><span class="missing-name" :style="nameStyle(name)">{{
                  name
                }}</span></template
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
  <StarterCatalog
    v-if="starterCatalogVisible && hasRecipes"
    :initially-open="route.query.discover === '1'"
    :pantry-ids="pantryIds"
    :variants-enabled="pathVisible('starter-variants')"
    :pantry-matching-enabled="pathVisible('starter-pantry-matching')"
    :open-for-cooking="cookingJourney"
  />
  <RecipePublishedPanel
    v-if="
      starterCatalogVisible && pathVisible('recipe-editorial') && hasRecipes
    "
  />
</template>

<style scoped>
.archive-bar {
  margin: 14px 0;
}
.archive-state {
  margin-top: 14px;
}
.archive-filters {
  margin: 12px 0 6px;
}
/* Keep both filter labels and two-digit counts on one row at 320px. */
@media (max-width: 339.98px) {
  .archive-filters .filter-pills__pill {
    gap: 5px;
    padding-inline: 9px 6px;
  }
}
.archive-check-hidden {
  visibility: hidden;
}
.archive-results {
  margin: 8px 0 6px;
  color: #5d5462;
  font-size: 15px;
}
.archive-mark {
  border-radius: 4px;
  background: #ffefa6;
  color: inherit;
}
.card-arrow {
  position: absolute;
  top: 50%;
  right: var(--space-3);
  transform: translateY(-50%);
  display: inline-flex;
  color: #6b4c9a;
  pointer-events: none;
}
.cards {
  display: grid;
  /* A long word breaks instead of widening the column (#101). */
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}
@media (min-width: 720px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.card {
  container-type: inline-size;
  position: relative;
  padding: 0;
  min-height: 76px;
  border: 1px solid #e3d9ee;
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow-card);
}
.card-link {
  display: block;
  min-height: 44px;
  /* The bottom space keeps a name of several lines apart from the line below. */
  padding: 0.6rem calc(var(--space-3) + 28px) 0.2rem var(--space-3);
  color: #4a3270;
  font-size: 18px;
  font-weight: 700;
  text-decoration: none;
  /* A word longer than the card breaks instead of leaving it. */
  overflow-wrap: anywhere;
  hyphens: auto;
}
.card--measuring .card-link {
  overflow-wrap: normal;
  hyphens: manual;
}
/* The whole card is the click target of the one link. */
.card-link::after {
  content: "";
  position: absolute;
  inset: 0;
}
.badge {
  display: block;
  width: fit-content;
  margin: 0.125rem var(--space-3) var(--space-2);
  padding: 0.1rem 0.6rem;
  border-radius: 1rem;
  font-size: 0.85rem;
  font-weight: 700;
  pointer-events: none;
}
.badge-ok {
  background: #e1f0cc;
  color: #2f5a0c;
}
.badge-missing {
  background: #ffe4d0;
  color: #8a3f0c;
}
.secondary {
  display: block;
  padding: 0 calc(var(--space-3) + 28px) var(--space-2) var(--space-3);
  color: #5d5462;
  font-size: 14px;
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
  min-width: min(3.5em, calc(var(--name-length) * 0.3em));
}
.missing-separator {
  flex: none;
}
.missing-rest {
  flex: none;
  font-weight: 700;
}
/* The first word does not fit beside the chip: the chip moves below the name, left-aligned,
   and the name has the whole width (#172). */
.card--chip-below .card-link {
  padding-bottom: 0;
}
.card--chip-below .card-link::before {
  content: none;
}
.card--chip-below .card-link wbr {
  display: none;
}
.card--chip-below .badge {
  position: static;
  display: block;
  width: fit-content;
  margin: 0.125rem var(--space-3) var(--space-1);
}
/* Last element of a complete card: keeps the chip off the lower card edge. */
.card--chip-below .badge:last-child {
  margin-bottom: var(--space-2);
}
/* 360 px and narrower: 16 px keeps a 25-letter word whole in the system font (#101). */
@container (max-width: 21rem) {
  .card-link {
    padding-right: var(--space-3);
    font-size: 16px;
  }
  /* The arrow moves down to the row of the status pill, so the name keeps the full width. */
  .card-arrow {
    top: auto;
    bottom: 0.6rem;
    transform: none;
  }
}
/* Narrow cards (320 px screens): less side padding, so the title keeps more of the width. */
@container (max-width: 19rem) {
  .card-link {
    padding: 0.6rem min(1rem, 5vw) 0.2rem min(1rem, 5vw);
  }
  .badge {
    margin-left: min(1rem, 5vw);
  }
  .card-arrow {
    right: min(1rem, 5vw);
  }
}
/* Very little room, e.g. large text: the names give way so that "+n" stays. */
@container (max-width: 14rem) {
  .missing-name {
    min-width: 0;
  }
}
</style>

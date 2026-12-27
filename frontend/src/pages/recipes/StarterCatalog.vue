<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useId, watch } from "vue";
import { sessionRevision, useSession } from "../../account/useSession";
import { captureSessionScope } from "../../account/sessionScope";
import { writesBlocked } from "../../offline/offlineStatus";
import { request } from "../../api/client";
import {
  preferCookingTime,
  preferredTime,
  type CookingTimeRange,
} from "../../recipes/preferredCookingTime";
import { useI18n } from "vue-i18n";
import {
  selectMatchedStarterRecipes,
  starterCatalogMessages,
} from "../../recipes/starterCatalog";

import type { guidedRecipeControls } from "../../recipes/starterGuide";
import StarterGuide from "./StarterGuide.vue";
import RecipeThumbnail from "./RecipeThumbnail.vue";

// Undefined preserves the starter view on the empty pantry page. Null means the
// archive does not know the current live pantry and must not claim any match.
const props = withDefaults(
  defineProps<{
    pantryIds?: ReadonlySet<number> | null;
    variantsEnabled?: boolean;
    pantryMatchingEnabled?: boolean;
    openForCooking?: boolean;
    initiallyOpen?: boolean;
  }>(),
  {
    pantryIds: undefined,
    variantsEnabled: true,
    pantryMatchingEnabled: true,
    openForCooking: false,
    initiallyOpen: false,
  },
);
const { t, locale } = useI18n();
const messages = computed(() => starterCatalogMessages(locale.value));
const query = ref("");
const searchInput = ref<HTMLInputElement | null>(null);
const filter = ref("all");
const quickOnly = ref(false);
const fewOnly = ref(false);
const cooking = computed(
  () => props.openForCooking && props.pantryMatchingEnabled,
);
const sort = ref(
  cooking.value && props.pantryIds != null ? "pantry" : "curated",
);
const controlsId = useId();
const catalog = ref<HTMLDetailsElement | null>(null);
const session = useSession();
const catalogOpen = ref(false);
const preferredRange = ref<CookingTimeRange | null>(null);
let preferenceGeneration = 0;
async function loadPreferredRange(): Promise<void> {
  const run = ++preferenceGeneration;
  preferredRange.value = null;
  if (
    !catalogOpen.value ||
    session.state.value !== "signedIn" ||
    !session.email.value ||
    writesBlocked.value
  )
    return;
  const current = captureSessionScope();
  const result = await request("get", "/account/preferences");
  if (run !== preferenceGeneration || !current() || !result.ok) return;
  if (!result.data.enabled) return;
  const confirmation = await request("get", "/session");
  if (
    run !== preferenceGeneration ||
    !current() ||
    !confirmation.ok ||
    confirmation.data.email !== session.email.value ||
    (session.accountId.value !== null &&
      confirmation.data.accountId !== session.accountId.value) ||
    writesBlocked.value
  )
    return;
  preferredRange.value = preferredTime(result.data);
}
watch(
  [
    catalogOpen,
    session.state,
    session.accountId,
    session.email,
    sessionRevision,
    writesBlocked,
  ],
  () => void loadPreferredRange(),
  { flush: "sync" },
);
onUnmounted(() => {
  preferenceGeneration++;
});
const recipes = computed(() => {
  const result = selectMatchedStarterRecipes(
    locale.value,
    {
      query: query.value,
      filter: filter.value,
      quickOnly: quickOnly.value,
      fewOnly: fewOnly.value,
      sort: sort.value,
    },
    props.pantryMatchingEnabled && sort.value === "pantry"
      ? (props.pantryIds ?? null)
      : null,
  );
  return sort.value === "curated"
    ? preferCookingTime(result, preferredRange.value)
    : result;
});
const PAGE_SIZE = 12;
const shownCount = ref(PAGE_SIZE);
const cards = ref<HTMLElement | null>(null);
const displayedRecipes = computed(() =>
  recipes.value.slice(0, shownCount.value),
);
watch(
  [() => props.pantryIds, () => props.pantryMatchingEnabled],
  ([ids, enabled]) => {
    if ((ids == null || !enabled) && sort.value === "pantry")
      sort.value = "curated";
  },
  { flush: "sync" },
);
watch(cooking, (open) => {
  if (open && props.pantryIds != null) sort.value = "pantry";
});
watch(recipes, () => {
  shownCount.value = PAGE_SIZE;
});
const filtered = computed(
  () =>
    query.value !== "" ||
    filter.value !== "all" ||
    quickOnly.value ||
    fewOnly.value ||
    sort.value !== "curated",
);
function applyGuide(controls: ReturnType<typeof guidedRecipeControls>): void {
  query.value = controls.query;
  filter.value = controls.filter;
  quickOnly.value = false;
  fewOnly.value = false;
  sort.value = controls.sort;
}
async function showPantryMatches(): Promise<void> {
  if (!props.pantryMatchingEnabled || props.pantryIds == null) return;
  sort.value = "pantry";
  if (catalog.value) catalog.value.open = true;
  await nextTick();
  (
    cards.value?.querySelector<HTMLAnchorElement>(".starter-catalog__link") ??
    searchInput.value
  )?.focus();
}
async function showMore(): Promise<void> {
  const firstNew = shownCount.value;
  shownCount.value += PAGE_SIZE;
  await nextTick();
  cards.value
    ?.querySelectorAll<HTMLAnchorElement>(".starter-catalog__link")
    [firstNew]?.focus();
}
function reset(): void {
  query.value = "";
  filter.value = "all";
  quickOnly.value = false;
  fewOnly.value = false;
  sort.value = "curated";
  searchInput.value?.focus();
}
</script>

<template>
  <div
    v-if="pantryMatchingEnabled && pantryIds !== undefined"
    class="starter-catalog__match-trigger"
  >
    <button
      v-if="pantryIds !== null"
      type="button"
      class="btn-secondary"
      :aria-controls="`${controlsId}-panel`"
      @click="showPantryMatches"
    >
      {{ messages.pantryMatch }}
    </button>
    <p v-else role="status">{{ messages.pantryUnknown }}</p>
  </div>
  <details
    :id="`${controlsId}-panel`"
    ref="catalog"
    class="starter-catalog surface"
    :open="openForCooking || initiallyOpen"
    @toggle="catalogOpen = ($event.target as HTMLDetailsElement).open"
  >
    <summary>{{ messages.heading }}</summary>
    <p>{{ t("recipes.starterCopy.catalogueIntro") }}</p>
    <StarterGuide @apply="applyGuide" />
    <div class="starter-catalog__controls">
      <label class="starter-catalog__search" :for="`${controlsId}-query`">
        {{ messages.search }}
        <input
          :id="`${controlsId}-query`"
          ref="searchInput"
          v-model="query"
          type="search"
          maxlength="100"
        />
      </label>
      <label :for="`${controlsId}-filter`">
        {{ messages.filter }}
        <select :id="`${controlsId}-filter`" v-model="filter">
          <option value="all">{{ messages.all }}</option>
          <option value="vegetarian">{{ messages.vegetarian }}</option>
          <option value="vegan">{{ messages.vegan }}</option>
        </select>
      </label>
      <label :for="`${controlsId}-sort`">
        {{ messages.sort }}
        <select :id="`${controlsId}-sort`" v-model="sort">
          <option value="curated">{{ messages.curated }}</option>
          <option value="time">{{ messages.time }}</option>
          <option value="ingredients">{{ messages.ingredients }}</option>
          <option
            v-if="pantryMatchingEnabled && pantryIds !== undefined"
            value="pantry"
            :disabled="pantryIds === null"
          >
            {{ messages.pantrySort }}
          </option>
        </select>
      </label>
    </div>
    <div class="starter-catalog__constraints">
      <label>
        <input v-model="quickOnly" type="checkbox" />
        <span>{{ messages.quick }}</span>
      </label>
      <label>
        <input v-model="fewOnly" type="checkbox" />
        <span>{{ messages.few }}</span>
      </label>
    </div>
    <div class="starter-catalog__status">
      <p role="status">
        {{
          recipes.length === 0
            ? messages.empty
            : `${recipes.length}: ${messages.results}`
        }}
      </p>
      <button
        v-if="filtered"
        type="button"
        class="btn-secondary"
        @click="reset"
      >
        {{ messages.reset }}
      </button>
    </div>
    <p
      v-if="pantryMatchingEnabled && sort === 'pantry' && pantryIds != null"
      class="starter-catalog__ingredients"
    >
      {{ messages.pantryHint }}
    </p>
    <div ref="cards" class="starter-catalog__grid">
      <article
        v-for="recipe in displayedRecipes"
        :key="recipe.id"
        class="starter-catalog__card"
      >
        <RecipeThumbnail :recipe-id="recipe.id" />
        <RouterLink
          class="starter-catalog__link"
          :to="{ name: 'starter-recipe', params: { id: recipe.id } }"
        >
          {{ recipe.name }}
        </RouterLink>
        <p>{{ recipe.summary }}</p>
        <p v-if="recipe.diet" class="starter-catalog__diet">
          {{ messages[recipe.diet] }}
        </p>
        <p class="starter-catalog__meta">
          {{ recipe.minutes }} {{ messages.minutes }} {{ " · " }}
          {{ recipe.servings }}
          {{ messages.servings }}
        </p>
        <div
          v-if="recipe.missingCount !== null"
          class="starter-catalog__matching"
        >
          <strong>{{
            recipe.missingCount === 0
              ? messages.pantryAll
              : `${messages.pantryMissing}: ${recipe.missingCount}`
          }}</strong>
          <p
            v-if="recipe.missingIngredients.length"
            class="starter-catalog__ingredients"
          >
            {{ recipe.missingIngredients.map(({ name }) => name).join(", ") }}
          </p>
        </div>
        <div
          v-if="variantsEnabled && recipe.variants.length"
          class="starter-catalog__variants"
        >
          <span>{{ messages.variantLabel }}</span>
          <div v-for="variant in recipe.variants" :key="variant.id">
            <RouterLink
              :to="{ name: 'starter-recipe', params: { id: variant.id } }"
            >
              {{ `${messages[variant.diet]}: ${variant.name}` }}
            </RouterLink>
          </div>
        </div>
      </article>
    </div>
    <button
      v-if="shownCount < recipes.length"
      type="button"
      class="btn-secondary starter-catalog__more"
      @click="showMore"
    >
      {{ messages.showMore }}
    </button>
    <p class="starter-catalog__ingredients">{{ messages.dietHint }}</p>
    <p class="starter-catalog__ingredients">{{ messages.ingredientHint }}</p>
  </details>
</template>

<style scoped>
.starter-catalog {
  margin-block: 14px;
  padding: var(--space-3);
}
.starter-catalog summary {
  display: list-item;
  cursor: pointer;
  min-height: 44px;
  align-content: center;
  font-weight: 700;
}
.starter-catalog__controls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}
.starter-catalog__controls label {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  font-weight: 600;
}
.starter-catalog__search {
  grid-column: 1 / -1;
}
.starter-catalog__controls select,
.starter-catalog__controls input {
  min-height: 44px;
  min-width: 0;
  width: 100%;
  margin: 0;
  color: inherit;
  background: var(--surface);
  border: 1px solid currentColor;
  border-radius: 8px;
  font: inherit;
  padding: var(--space-1);
}
@media (max-width: 390px) {
  .starter-catalog__controls {
    grid-template-columns: minmax(0, 1fr);
  }
}
.starter-catalog__constraints {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin-top: var(--space-1);
}
.starter-catalog__constraints label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  max-width: 100%;
  cursor: pointer;
}
.starter-catalog__constraints input {
  flex: none;
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--accent, currentColor);
}
.starter-catalog__status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-1);
  margin-block: var(--space-2);
}
.starter-catalog__status p {
  margin: 0;
}
.starter-catalog__diet {
  width: fit-content;
  max-width: 100%;
  padding: var(--space-1) var(--space-2);
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 600;
}
.starter-catalog__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}
@media (min-width: 720px) {
  .starter-catalog__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.starter-catalog__card {
  position: relative;
  border: 1px solid currentColor;
  border-radius: 12px;
  padding: var(--space-3);
  min-width: 0;
  overflow-wrap: anywhere;
}
.starter-catalog__card p {
  margin-block: var(--space-1);
}
.starter-catalog__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-weight: 700;
}
.starter-catalog__link::after {
  content: "";
  position: absolute;
  inset: 0;
}
.starter-catalog__meta {
  font-weight: 600;
}
.starter-catalog__ingredients {
  font-size: 0.9375rem;
}
.starter-catalog__variants {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: 0.9375rem;
  border-top: 1px solid currentColor;
  margin-top: var(--space-2);
  padding-top: var(--space-2);
}
.starter-catalog__variants a {
  position: relative;
  z-index: 1;
  align-content: center;
  min-height: 44px;
  font-weight: 600;
}
.starter-catalog__match-trigger {
  margin-top: var(--space-3);
}
.starter-catalog__match-trigger button {
  min-height: 44px;
  max-width: 100%;
}
.starter-catalog__matching {
  border-top: 1px solid currentColor;
  margin-top: var(--space-2);
  padding-top: var(--space-2);
}
.starter-catalog__more {
  margin-top: var(--space-3);
}
</style>

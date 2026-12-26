<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  selectStarterRecipes,
  starterCatalogMessages,
} from "../../recipes/starterCatalog";

import type { guidedRecipeControls } from "../../recipes/starterGuide";
import StarterGuide from "./StarterGuide.vue";

const { locale } = useI18n();
const messages = computed(() => starterCatalogMessages(locale.value));
const query = ref("");
const searchInput = ref<HTMLInputElement | null>(null);
const filter = ref("all");
const sort = ref("curated");
const controlsId = useId();
const recipes = computed(() =>
  selectStarterRecipes(locale.value, {
    query: query.value,
    filter: filter.value,
    sort: sort.value,
  }),
);
const PAGE_SIZE = 12;
const shownCount = ref(PAGE_SIZE);
const cards = ref<HTMLElement | null>(null);
const displayedRecipes = computed(() =>
  recipes.value.slice(0, shownCount.value),
);
watch(recipes, () => {
  shownCount.value = PAGE_SIZE;
});
const filtered = computed(
  () =>
    query.value !== "" || filter.value !== "all" || sort.value !== "curated",
);
function applyGuide(controls: ReturnType<typeof guidedRecipeControls>): void {
  query.value = controls.query;
  filter.value = controls.filter;
  sort.value = controls.sort;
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
  sort.value = "curated";
  searchInput.value?.focus();
}
</script>

<template>
  <details class="starter-catalog surface">
    <summary>{{ messages.heading }}</summary>
    <p>{{ messages.intro }}</p>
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
          <option value="quick">{{ messages.quick }}</option>
          <option value="few">{{ messages.few }}</option>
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
        </select>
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
    <div ref="cards" class="starter-catalog__grid">
      <article
        v-for="recipe in displayedRecipes"
        :key="recipe.id"
        class="starter-catalog__card"
      >
        <RouterLink
          class="starter-catalog__link"
          :to="{ name: 'recipe-create', query: { starter: recipe.id } }"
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
        <p class="starter-catalog__ingredients">
          {{
            recipe.ingredients.map((ingredient) => ingredient.name).join(", ")
          }}
        </p>
        <div v-if="recipe.variants.length" class="starter-catalog__variants">
          <span>{{ messages.variantLabel }}</span>
          <RouterLink
            v-for="variant in recipe.variants"
            :key="variant.id"
            :to="{ name: 'recipe-create', query: { starter: variant.id } }"
          >
            {{ `${messages[variant.diet]}: ${variant.name}` }}
          </RouterLink>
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
  align-content: center;
  min-height: 44px;
  font-weight: 600;
}
.starter-catalog__more {
  margin-top: var(--space-3);
}
</style>

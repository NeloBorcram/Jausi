<script setup lang="ts">
import OfflineHint from "../../offline/OfflineHint.vue";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import { useRecipeMatching } from "../../matching/useMatching";
import { setNotice } from "../../notice";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";
import apfi from "../../assets/figures/apfi.webp";
import banani from "../../assets/figures/banani.webp";
import beeri from "../../assets/figures/beeri.webp";
import brezi from "../../assets/figures/brezi.webp";
import broc from "../../assets/figures/broc.webp";
import kaesi from "../../assets/figures/kaesi.webp";
import peri from "../../assets/figures/peri.webp";
import semmi from "../../assets/figures/semmi.webp";
import { splitSteps } from "../../recipes/steps";
import { useRecipeDetail } from "../../recipes/useRecipeDetail";

const { t, locale } = useI18n();
const router = useRouter();
const id = Number(useRoute().params.id);
const {
  recipe,
  failure,
  offlineSince,
  confirmingDelete,
  deleteUnsent,
  load,
  askDelete,
  cancelDelete,
  confirmDelete,
} = useRecipeDetail(id);
const matching = useRecipeMatching(id);
const toEdit = { name: "recipe-edit", params: { id } };
// Recipe or pantry comes from the local copy: show its time, allow no changes (US-30).
const shownSince = computed(
  () => offlineSince.value ?? matching.offlineSince.value,
);
useOfflineCopy(() => shownSince.value);
// One message at most for the loads.
const alert = computed(() =>
  alertText(failure.value ?? matching.failure.value),
);
// A recipe that does not exist (or belongs to another account) gets its own view.
const notFound = computed(
  () =>
    failure.value?.kind === "error" && failure.value.error.code === "NOT_FOUND",
);
async function loadAll(): Promise<void> {
  // One request for the recipe serves both the details and the matching.
  const recipeLoad = load();
  await Promise.all([recipeLoad, matching.load(recipeLoad)]);
}
onMounted(loadAll);
// Catalog names come in the UI language: reload them after a language switch (#180).
watch(locale, () => void loadAll());
// Back online: reload, so the banner and the recipe follow the connection (US-30).
onUnmounted(onReconnect(loadAll));

// The status shows only when the matching delivered a count.
const missingCount = computed(() => matching.matched.value?.missingCount ?? 0);
const hasStatus = computed(() => matching.matched.value?.missingCount != null);
const allPresent = computed(() => matching.allPresent.value);
// One figure per recipe, always the same one (source: docs/assets/maskottchen, scaled down).
const figures = [apfi, banani, beeri, brezi, broc, kaesi, peri, semmi];
const figure = computed(() => figures[id % figures.length]);
const steps = computed(() => splitSteps(recipe.value?.instructions ?? ""));

function markClass(ingredientId: number): string[] {
  return ["mark", isMissing(ingredientId) ? "mark-missing" : "mark-ok"];
}

function isMissing(ingredientId: number): boolean {
  return (
    matching.matched.value?.missingIngredients.some(
      (item) => item.ingredientId === ingredientId,
    ) ?? false
  );
}

// The delete question takes the focus, on the harmless answer (#100).
const cancelButton = ref<HTMLButtonElement | null>(null);
watch(cancelButton, (button) => button?.focus());

// Closing the question without deleting returns the focus to the button that opened it.
const deleteButton = ref<HTMLButtonElement | null>(null);
async function closeQuestion(): Promise<void> {
  cancelDelete();
  await nextTick();
  deleteButton.value?.focus();
}

async function remove(): Promise<void> {
  if (!(await confirmDelete())) return;
  setNotice("recipes.delete.done");
  await router.push({ name: "archive" });
}
</script>

<template>
  <template v-if="notFound">
    <h1>{{ t("recipes.detail.notFound") }}</h1>
    <p>{{ t("recipes.detail.notFoundText") }}</p>
    <p>
      <RouterLink :to="{ name: 'archive' }">{{
        t("recipes.detail.toArchive")
      }}</RouterLink>
    </p>
  </template>
  <template v-else>
    <p v-if="alert" role="alert">{{ alert }}</p>
    <template v-if="failure?.kind === 'offline' && !recipe">
      <p>{{ t("offline.nothingStored") }}</p>
      <p>
        <button type="button" @click="loadAll">{{ t("status.retry") }}</button>
      </p>
    </template>
    <template v-if="recipe">
      <header class="recipe-head" data-testid="recipe-head">
        <div class="recipe-figure">
          <img :src="figure" alt="" width="58" height="58" />
        </div>
        <h1>{{ recipe.name }}</h1>
        <div
          v-if="hasStatus"
          class="head-pill"
          :class="{ 'head-pill-ok': allPresent }"
        >
          {{
            allPresent
              ? t("recipes.detail.headAllPresent")
              : t("recipes.detail.headMissing", { count: missingCount })
          }}
        </div>
      </header>
      <section class="card surface" aria-labelledby="ingredients-title">
        <div class="card-head">
          <!-- Icon: shopping basket, drawn after Lucide (https://lucide.dev, ISC). -->
          <svg class="card-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9h18l-2 11H5zM8 9l3-5M16 9l-3-5" />
          </svg>
          <h2 id="ingredients-title">{{ t("recipes.detail.ingredients") }}</h2>
          <RouterLink
            v-if="!writesBlocked"
            class="ghost-edit"
            :to="toEdit"
            :aria-label="t('recipes.detail.editIngredients')"
          >
            <template #default>{{ t("recipes.detail.edit") }}</template>
          </RouterLink>
        </div>
        <div v-if="hasStatus && !allPresent" class="missing-pill">
          {{ t("matching.missingSummary", { count: missingCount }) }}
        </div>
        <ul class="ingredients">
          <li
            v-for="line in recipe.ingredients"
            :key="line.ingredientId"
            :class="{
              'row-missing': hasStatus && isMissing(line.ingredientId),
            }"
          >
            <span v-if="line.quantity" class="quantity">{{
              line.quantity
            }}</span>
            <span class="ingredient-name">{{ line.name }}</span>
            <template v-if="hasStatus">
              <span :class="markClass(line.ingredientId)">
                <template v-if="isMissing(line.ingredientId)">{{
                  t("recipes.detail.ingredientMissing")
                }}</template>
                <template v-else>
                  <span aria-hidden="true">{{
                    t("recipes.detail.ingredientPresent")
                  }}</span>
                  <span class="visually-hidden">{{
                    t("recipes.detail.inPantry")
                  }}</span>
                </template>
              </span>
            </template>
          </li>
        </ul>
      </section>
      <section class="card surface" aria-labelledby="preparation-title">
        <div class="card-head">
          <!-- Icon: utensils, drawn after Lucide (https://lucide.dev, ISC). -->
          <svg class="card-icon" viewBox="0 0 24 24" aria-hidden="true">
            <ellipse cx="8" cy="7" rx="3.5" ry="5" />
            <path d="M8 12v9M17 3v18M14 3v5a3 3 0 0 0 6 0V3" />
          </svg>
          <h2 id="preparation-title">{{ t("recipes.detail.instructions") }}</h2>
          <RouterLink
            v-if="!writesBlocked"
            class="ghost-edit"
            :to="toEdit"
            :aria-label="t('recipes.detail.editPreparation')"
          >
            <template #default>{{ t("recipes.detail.edit") }}</template>
          </RouterLink>
        </div>
        <ol class="steps">
          <li v-for="(step, index) in steps" :key="index">
            <span class="step-number">{{ index + 1 }}</span>
            <span class="step-text">{{ step }}</span>
          </li>
        </ol>
      </section>
      <OfflineHint v-if="writesBlocked">
        {{ t("offline.recipeBlocked") }}
      </OfflineHint>
      <div v-else-if="!confirmingDelete" class="actions">
        <button
          ref="deleteButton"
          type="button"
          class="destructive"
          @click="askDelete()"
        >
          {{ t("recipes.detail.delete") }}
        </button>
      </div>
      <div
        v-else
        role="alertdialog"
        aria-labelledby="delete-question"
        @keydown.esc="closeQuestion()"
      >
        <p id="delete-question">{{ t("recipes.delete.confirm") }}</p>
        <p class="actions">
          <button type="button" class="destructive" @click="remove()">
            {{ t("recipes.delete.yes") }}
          </button>
          <button ref="cancelButton" type="button" @click="closeQuestion()">
            {{ t("recipes.delete.no") }}
          </button>
        </p>
      </div>
      <WriteAlert v-if="deleteUnsent">
        {{ alertText({ kind: "offline" }, "delete") }}
      </WriteAlert>
    </template>
  </template>
</template>

<style scoped>
/* Head card (#241): violet gradient, figure in a medallion at the top right. */
.recipe-head {
  container-type: inline-size;
  position: relative;
  margin: 30px 0 var(--space-3);
  padding: 18px var(--space-3) var(--space-3);
  border-radius: 16px;
  background: linear-gradient(135deg, var(--violet), var(--violet-light));
  color: #fff;
  box-shadow: 0 10px 28px rgb(74 50 112 / 35%);
}
.recipe-head h1 {
  margin: 0 72px 0 0;
  color: #fff;
  font-size: 1.5rem;
  overflow-wrap: anywhere;
}
.recipe-figure {
  position: absolute;
  top: -26px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  overflow: hidden;
  border: 4px solid #fff;
  border-radius: 50%;
  background: var(--medallion-bg);
  box-shadow: 0 4px 12px rgb(48 33 61 / 30%);
}
.recipe-figure img {
  width: 58px;
  height: 58px;
  object-fit: contain;
}
.head-pill {
  display: inline-block;
  margin: 12px 0 0;
  padding: 2px 12px;
  border-radius: 999px;
  background: var(--missing-pill-bg);
  color: var(--missing-text);
  font-size: 0.875rem;
  font-weight: 700;
}
.head-pill-ok {
  background: var(--ok-pill-bg);
  color: var(--ok-text);
}
/* Cards for ingredients and preparation. */
.card {
  container-type: inline-size;
  margin: var(--space-3) 0;
  padding: var(--space-2) 20px var(--space-3);
  border: 1px solid var(--border);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 6px 18px rgb(107 76 154 / 14%);
}
.card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  color: var(--violet-dark);
}
/* The title never breaks inside the word; the button moves below it when both do not fit. */
.card-head h2 {
  flex: 1 0 auto;
  margin: 0;
  font-size: 1.125rem;
  hyphens: none;
  overflow-wrap: normal;
  white-space: nowrap;
}
.card-icon {
  flex: none;
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  stroke-linecap: round;
}
.ghost-edit {
  margin-left: auto;
  display: inline-flex;
  flex: none;
  align-items: center;
  min-height: 44px;
  padding: 0 var(--space-3);
  border: 1px solid var(--violet);
  border-radius: 999px;
  background: none;
  color: var(--violet);
  font-weight: 700;
  text-decoration: none;
}
.ghost-edit:hover {
  background: var(--border);
}
.ghost-edit:focus-visible {
  outline: 3px solid var(--violet);
  outline-offset: 2px;
}
.missing-pill {
  display: inline-block;
  margin: 0 0 var(--space-2);
  padding: 2px 12px;
  border-radius: 999px;
  background: var(--missing-pill-bg);
  color: var(--missing-text);
  font-size: 0.875rem;
  font-weight: 700;
}
/* One column grid for the whole list: the quantity column is as wide as the longest quantity
   (at most 50 %), so units are not broken; the rows share it, names line up. */
.ingredients {
  display: grid;
  grid-template-columns: fit-content(50%) minmax(0, 1fr) auto;
  column-gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
/* Fixed quantity column (also empty). The tint of a
   missing row reaches 8px beyond the list (shadows), so the text stays aligned with the card. */
.ingredients li {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: baseline;
  min-height: 44px;
  padding-block: 0.6rem;
  border-top: 1px solid var(--border);
}
.ingredients li.row-missing {
  border-top-color: transparent;
  border-radius: 10px;
  background: var(--missing-row-bg);
  box-shadow:
    -8px 0 0 var(--missing-row-bg),
    8px 0 0 var(--missing-row-bg);
}
/* The quantity column stays, empty or not: names and marks line up across rows. */
.ingredient-name {
  grid-column: 2;
}
.quantity,
.ingredient-name {
  min-width: 0;
  overflow-wrap: break-word;
  hyphens: manual;
}
/* Only an overlong quantity may break inside a word. */
.quantity {
  overflow-wrap: anywhere;
}
.quantity {
  color: var(--violet);
  font-weight: 800;
}
.mark {
  justify-self: end;
  font-weight: 800;
}
.mark-ok {
  color: var(--ok-text);
}
.mark-missing {
  color: var(--missing-text);
}
.steps {
  margin: 0;
  padding: 0;
  list-style: none;
}
.steps li {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 6px 0;
  min-height: 44px;
}
.step-number {
  display: grid;
  flex: 0 0 32px;
  place-items: center;
  box-sizing: border-box;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--violet);
  color: #fff;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1;
}
.step-text {
  flex: 1;
  min-width: 0;
  padding-top: 3px;
  overflow-wrap: anywhere;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
  margin: var(--space-3) 0;
}
.destructive {
  margin: 0;
  border-color: var(--danger);
  color: var(--danger);
}
@media (max-width: 400px) {
  .ingredients {
    column-gap: var(--space-1);
  }
  .card-head h2 {
    font-size: 1rem;
  }
  .card-head {
    gap: var(--space-1);
  }
  .ghost-edit {
    padding: 0 10px;
    font-size: 0.875rem;
  }
}
@media (max-width: 359px) {
  .card {
    padding-inline: var(--space-3);
  }
}
/* Large text on a narrow card (container width in em of the card's own text size, so it
   follows the text size): stack the quantity below the name, smaller head title. */
@container (max-width: 12em) {
  .ingredients,
  .ingredients li {
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: 0;
  }
  .ingredients li {
    grid-template-columns: subgrid;
  }
  .ingredients .ingredient-name {
    grid-row: 1;
    grid-column: 1;
  }
  .ingredients .mark {
    grid-row: 1;
    grid-column: 2;
  }
  .ingredients .quantity {
    grid-row: 2;
    grid-column: 1 / -1;
  }
  .recipe-head h1 {
    margin: 32px 0 0;
    font-size: 1rem;
    overflow-wrap: break-word;
    hyphens: manual;
  }
}
</style>

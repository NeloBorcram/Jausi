<script setup lang="ts">
import OfflineHint from "../../offline/OfflineHint.vue";
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "../../components/AppIcon.vue";
import NotFoundCard from "../../components/NotFoundCard.vue";
import LeaveDialog from "../../components/LeaveDialog.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import { useRecipeMatching } from "../../matching/useMatching";
import { setNotice } from "../../notice";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";
import { visibleRecipeIngredients } from "../../recipes/recipeIngredientView";
import { splitSteps } from "../../recipes/steps";
import { useLeaveGuard } from "../../recipes/useLeaveGuard";
import { useRecipeDetail } from "../../recipes/useRecipeDetail";
import { useSectionSave } from "../../recipes/useSectionSave";
import RecipeHeadCard from "./RecipeHeadCard.vue";
import CookingMode from "./CookingMode.vue";
import { useExperiencePathHints } from "../../account/experiencePaths";
import RecipeShoppingAction from "../shopping/RecipeShoppingAction.vue";
import RecipeIngredientsEdit from "./RecipeIngredientsEdit.vue";
import RecipePreparationEdit from "./RecipePreparationEdit.vue";
import RecipeSubstitutions from "./RecipeSubstitutions.vue";
import ServingPicker from "./ServingPicker.vue";
import { projectServings } from "../../recipes/servingProjection";
import { sessionRevision } from "../../account/useSession";
import type { Recipe } from "../../recipes/types";
import { integrationRequest } from "../../api/client";
import { downloadPortableRecipe } from "../../recipes/portableRecipe";
import {
  selectCookingVariant,
  type VariantKind,
} from "../../recipes/adaptiveCooking";
import AdaptiveRecipeEditor from "./AdaptiveRecipeEditor.vue";
import type { CookingRecipe } from "../../recipes/cookingRecipe";

const { t, locale } = useI18n();
const { visible: pathVisible } = useExperiencePathHints();
const router = useRouter();
const route = useRoute();
const id = Number(route.params.id);
const exportError = ref("");
async function exportRecipe() {
  const revision = sessionRevision.value;
  exportError.value = "";
  const result = await integrationRequest(
    "get",
    "/v1/recipe-imports/{id}/export",
    {
      params: { id },
    },
  );
  if (revision !== sessionRevision.value) return;
  if (result.ok) downloadPortableRecipe(result.data);
  else exportError.value = alertText(result) ?? t("recipeIntegration.failed");
}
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
const hasStatus = computed(() => {
  const result = matching.matched.value;
  if (matching.failure.value || result?.missingCount == null || !recipe.value)
    return false;
  // The ingredient list may have just been edited. Wait for its own matching result.
  const ids = new Set(
    result.recipe.ingredients.map(({ ingredientId }) => ingredientId),
  );
  return (
    result.recipe.id === recipe.value.id &&
    ids.size === recipe.value.ingredients.length &&
    recipe.value.ingredients.every(({ ingredientId }) => ids.has(ingredientId))
  );
});
const allPresent = computed(() => matching.allPresent.value);
const missingIds = computed(() =>
  hasStatus.value
    ? new Set(
        matching.matched.value?.missingIngredients.map(
          ({ ingredientId }) => ingredientId,
        ),
      )
    : null,
);
// A meal plan is a reversible, page-local projection. Saved ingredients and
// original instructions are never modified by changing servings or alternatives.
const selectedVariant = ref<VariantKind>("original");
const variantRecipe = computed(() =>
  recipe.value
    ? selectCookingVariant(recipe.value, selectedVariant.value)
    : null,
);
const servings = ref<number | null>(null);
const alternativeIngredients = ref<Recipe["ingredients"] | null>(null);
const mealEnabled = computed(() => pathVisible("shopping-list"));
const alternativesEnabled = computed(() => pathVisible("starter-variants"));
watch(
  [recipe, sessionRevision, mealEnabled, alternativesEnabled],
  () => {
    selectedVariant.value = "original";
    servings.value = recipe.value?.servings ?? null;
    alternativeIngredients.value = null;
  },
  { immediate: true, flush: "sync" },
);
watch(selectedVariant, () => {
  servings.value = variantRecipe.value?.servings ?? null;
  alternativeIngredients.value = null;
});
const meal = computed(() => {
  const saved = variantRecipe.value;
  if (!saved) return null;
  const base = {
    ...saved,
    ingredients: alternativeIngredients.value ?? saved.ingredients,
  };
  return projectServings(
    base,
    servings.value ?? saved.servings ?? 0,
    locale.value,
  );
});
const scaled = computed(() =>
  Boolean(
    variantRecipe.value?.servings &&
    meal.value &&
    meal.value.recipe.servings !== variantRecipe.value.servings,
  ),
);
const mealRecipe = computed<CookingRecipe | null>(() => {
  if (!meal.value) return null;
  const review = [
    ...(alternativeIngredients.value
      ? [t("recipes.meal.alternativeReview")]
      : []),
    ...(scaled.value ? [t("recipes.meal.scaledReview")] : []),
    ...(scaled.value && meal.value.needsReview
      ? [t("recipes.meal.unscaledReview")]
      : []),
  ].join(" ");
  return {
    ...meal.value.recipe,
    ...(selectedVariant.value !== "original"
      ? { variantKind: selectedVariant.value }
      : {}),
    ...(review ? { preparationReview: review } : {}),
  };
});
const mealMissingIds = computed(() =>
  alternativeIngredients.value !== null || selectedVariant.value !== "original"
    ? null
    : missingIds.value,
);
const mealHasStatus = computed(
  () =>
    hasStatus.value &&
    alternativeIngredients.value === null &&
    selectedVariant.value === "original",
);
const missingOnly = ref(false);
const canFilterMissing = computed(
  () => mealHasStatus.value && !allPresent.value,
);
watch(
  canFilterMissing,
  (available) => {
    if (!available) missingOnly.value = false;
  },
  { flush: "sync" },
);
const visibleIngredients = computed(() =>
  visibleRecipeIngredients(
    mealRecipe.value?.ingredients ?? [],
    mealMissingIds.value,
    missingOnly.value,
  ),
);
const steps = computed(() =>
  splitSteps(variantRecipe.value?.instructions ?? ""),
);

// Every area edits in place (#241); each one saves on its own and keeps the others as they are.
type Section = "head" | "ingredients" | "preparation" | "adaptive";
const editing = reactive<Record<Section, boolean>>({
  head: false,
  ingredients: false,
  preparation: false,
  adaptive: false,
});
const unsaved = reactive<Record<Section, boolean>>({
  head: false,
  ingredients: false,
  preparation: false,
  adaptive: false,
});
watch(
  () => editing.ingredients,
  (editingIngredients) => {
    if (editingIngredients) missingOnly.value = false;
  },
);
const anyUnsaved = computed(() => Object.values(unsaved).some(Boolean));
const sections = useSectionSave(id, recipe, anyUnsaved);
const leave = useLeaveGuard(anyUnsaved);
const headCard = ref<InstanceType<typeof RecipeHeadCard> | null>(null);
const ingredientsButton = ref<HTMLButtonElement | null>(null);
const preparationButton = ref<HTMLButtonElement | null>(null);

/** Screen reader message after a save, in the area that was saved. */
const status = ref("");
function announce(section: Section): void {
  status.value = "";
  // A changed text is read out again even when the same area is saved twice.
  void nextTick(() => {
    status.value = t(`recipes.detail.saved.${section}`);
  });
}

/** Closes a section (saved or cancelled); the focus returns to the button that opened it. */
async function close(section: Section): Promise<void> {
  editing[section] = false;
  unsaved[section] = false;
  await nextTick();
  if (section === "head") headCard.value?.focusEdit();
  else if (section === "ingredients") ingredientsButton.value?.focus();
  else preparationButton.value?.focus();
  // Other ingredients can change what is missing.
  if (section === "ingredients") void matching.load();
}

function markClass(ingredientId: number): string[] {
  return ["mark", isMissing(ingredientId) ? "mark-missing" : "mark-ok"];
}

function isMissing(ingredientId: number): boolean {
  return missingIds.value?.has(ingredientId) ?? false;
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
  <NotFoundCard
    v-if="notFound"
    :title="t('recipes.detail.notFound')"
    :text="t('recipes.detail.notFoundText')"
    :to="{ name: 'archive' }"
    :button-label="t('recipes.detail.toArchive')"
  />
  <template v-else>
    <p v-if="alert" role="alert" class="back-clear">{{ alert }}</p>
    <template v-if="failure?.kind === 'offline' && !recipe">
      <p>{{ t("offline.nothingStored") }}</p>
      <p>
        <button type="button" @click="loadAll">{{ t("status.retry") }}</button>
      </p>
    </template>
    <template v-if="recipe">
      <RecipeHeadCard
        ref="headCard"
        :recipe="recipe"
        :has-status="mealHasStatus"
        :all-present="allPresent"
        :missing-count="missingCount"
        :editing="editing.head"
        :can-edit="!writesBlocked && !unsaved.adaptive"
        :saving="sections.saving.value"
        :save="sections.save"
        @edit="
          selectedVariant = 'original';
          editing.head = true;
        "
        @saved="announce('head')"
        @close="close('head')"
        @dirty="unsaved.head = $event"
      />
      <div
        v-if="
          !writesBlocked &&
          !unsaved.adaptive &&
          !Object.values(editing).some(Boolean)
        "
        class="recipe-full-edit"
      >
        <RouterLink :to="{ name: 'recipe-edit', params: { id: recipe.id } }">{{
          t("recipes.meal.editFullRecipe")
        }}</RouterLink>
        <button
          v-if="pathVisible('recipe-import')"
          type="button"
          class="btn btn-secondary"
          @click="exportRecipe"
        >
          {{ t("recipeIntegration.export") }}
        </button>
        <p v-if="exportError" role="alert">{{ exportError }}</p>
      </div>
      <section
        v-if="
          mealEnabled && mealRecipe && !Object.values(editing).some(Boolean)
        "
        class="card surface meal-planning-card"
        :aria-label="t('recipes.meal.plan')"
      >
        <template v-if="recipe.cooking?.variants?.length">
          <label for="meal-variant">{{ t("adaptiveCooking.variant") }}</label>
          <select
            id="meal-variant"
            v-model="selectedVariant"
            data-testid="recipe-variant"
          >
            <option value="original">
              {{ t("adaptiveCooking.original") }}
            </option>
            <option
              v-for="variant in recipe.cooking.variants"
              :key="variant.kind"
              :value="variant.kind"
            >
              {{
                variant.kind === "vegan"
                  ? t("adaptiveCooking.vegan")
                  : t("adaptiveCooking.vegetarian")
              }}
            </option>
          </select>
          <p v-if="selectedVariant !== 'original'">
            {{ t("adaptiveCooking.unverified") }}
          </p>
        </template>
        <ServingPicker
          v-if="variantRecipe?.servings && servings !== null"
          v-model="servings"
          :original="variantRecipe!.servings!"
        />
        <p v-if="scaled">{{ t("recipes.meal.scaledReview") }}</p>
        <p v-if="scaled && meal?.needsReview" role="status">
          {{ t("recipes.meal.unscaledReview") }}
        </p>
        <div v-if="alternativeIngredients" class="meal-preview">
          <div>
            <strong>{{ t("recipes.meal.alternativesActive") }}</strong>
            <p>{{ t("recipes.meal.alternativeReview") }}</p>
          </div>
          <button
            type="button"
            class="btn-secondary"
            @click="alternativeIngredients = null"
          >
            {{ t("recipes.substitutions.clear") }}
          </button>
        </div>
        <RecipeSubstitutions
          v-if="alternativesEnabled && selectedVariant === 'original'"
          :recipe="recipe"
          :disabled="writesBlocked || offlineSince !== null"
          allow-preview
          @preview="alternativeIngredients = $event"
        />
        <RecipeShoppingAction
          :ingredients="mealRecipe.ingredients"
          :missing-ids="mealMissingIds"
          :enabled="mealEnabled"
        />
        <CookingMode
          :recipe="mealRecipe"
          :missing-ids="mealMissingIds"
          :auto-start="
            route.query.cook === '1' && !recipe.cooking?.variants?.length
          "
          launch-in-hub
        />
      </section>
      <RecipeSubstitutions
        v-else-if="alternativesEnabled && !Object.values(editing).some(Boolean)"
        :recipe="recipe"
        :disabled="writesBlocked || offlineSince !== null"
      />
      <AdaptiveRecipeEditor
        v-if="
          (mealEnabled || unsaved.adaptive) &&
          !editing.head &&
          !editing.ingredients &&
          !editing.preparation
        "
        :recipe="recipe"
        :saving="
          sections.saving.value || writesBlocked || offlineSince !== null
        "
        :save="sections.save"
        @dirty="unsaved.adaptive = $event"
      />
      <section
        class="card surface"
        :class="{ 'card-editing': editing.ingredients }"
        aria-labelledby="ingredients-title"
        data-testid="ingredients-card"
      >
        <div class="card-head">
          <span class="recipe-card-tile" aria-hidden="true">
            <AppIcon name="basket" :size="24" />
          </span>
          <h2 id="ingredients-title">
            {{
              editing.ingredients
                ? t("recipes.detail.editIngredients")
                : t("recipes.detail.ingredients")
            }}
          </h2>
          <button
            v-if="!writesBlocked && !editing.ingredients"
            ref="ingredientsButton"
            type="button"
            class="ghost-edit"
            :aria-label="t('recipes.detail.editIngredients')"
            :title="t('recipes.detail.editIngredients')"
            @click="
              selectedVariant = 'original';
              editing.ingredients = true;
            "
            :disabled="unsaved.adaptive"
          >
            <AppIcon name="pencil" :size="22" />
          </button>
        </div>
        <RecipeIngredientsEdit
          v-if="editing.ingredients"
          :recipe="recipe"
          :saving="sections.saving.value"
          :save="sections.save"
          @saved="announce('ingredients')"
          @close="close('ingredients')"
          @dirty="unsaved.ingredients = $event"
        />
        <template v-if="!editing.ingredients && mealHasStatus">
          <div v-if="canFilterMissing" class="missing-overview">
            <span class="missing-pill">
              {{ t("matching.missingSummary", { count: missingCount }) }}
            </span>
            <button
              type="button"
              class="btn-secondary missing-filter"
              :aria-pressed="missingOnly"
              @click="missingOnly = !missingOnly"
            >
              {{ t("recipes.detail.missingOnly") }}
            </button>
          </div>
          <p class="match-hint">
            {{
              allPresent
                ? t("matching.allPresent")
                : t("recipes.detail.presenceHint")
            }}
          </p>
        </template>
        <ul v-if="!editing.ingredients" class="ingredients">
          <li
            v-for="line in visibleIngredients"
            :key="line.ingredientId"
            :class="{
              'row-missing': mealHasStatus && isMissing(line.ingredientId),
            }"
          >
            <span v-if="line.quantity" class="quantity">{{
              line.quantity
            }}</span>
            <span class="ingredient-name">{{ line.name }}</span>
            <template v-if="mealHasStatus">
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
      <section
        class="card surface"
        :class="{ 'card-editing': editing.preparation }"
        aria-labelledby="preparation-title"
        data-testid="preparation-card"
      >
        <div class="card-head">
          <span class="recipe-card-tile" aria-hidden="true">
            <AppIcon name="fork" :size="24" />
          </span>
          <h2 id="preparation-title">
            {{
              editing.preparation
                ? t("recipes.detail.editPreparation")
                : t("recipes.detail.instructions")
            }}
          </h2>
          <button
            v-if="!writesBlocked && !editing.preparation"
            ref="preparationButton"
            type="button"
            class="ghost-edit"
            :aria-label="t('recipes.detail.editPreparation')"
            :title="t('recipes.detail.editPreparation')"
            @click="
              selectedVariant = 'original';
              editing.preparation = true;
            "
            :disabled="unsaved.adaptive"
          >
            <AppIcon name="pencil" :size="22" />
          </button>
        </div>
        <RecipePreparationEdit
          v-if="editing.preparation"
          :recipe="recipe"
          :saving="sections.saving.value"
          :save="sections.save"
          @saved="announce('preparation')"
          @close="close('preparation')"
          @dirty="unsaved.preparation = $event"
        />
        <ol v-else class="steps">
          <li v-for="(step, index) in steps" :key="index">
            <span class="step-number">{{ index + 1 }}</span>
            <span class="step-text">{{ step }}</span>
          </li>
        </ol>
      </section>
      <p role="status" class="visually-hidden">{{ status }}</p>
      <WriteAlert v-if="sections.otherAccount.value">
        {{ t("recipes.form.otherAccount") }}
        <a href="/login" target="_blank" rel="noopener">{{
          t("recipes.form.signIn")
        }}</a>
      </WriteAlert>
      <WriteAlert v-if="sections.signedOut.value">
        {{ t("recipes.form.signedOut") }}
        <a href="/login" target="_blank" rel="noopener">{{
          t("recipes.form.signIn")
        }}</a>
      </WriteAlert>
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
  <LeaveDialog
    :open="leave.asking.value"
    @stay="leave.stay"
    @discard="leave.discard"
  />
</template>

<style scoped>
.recipe-full-edit {
  display: flex;
  justify-content: flex-end;
}
.recipe-full-edit a {
  min-height: 44px;
  align-content: center;
  font-size: 0.9rem;
}

.meal-planning-card p {
  margin-block: var(--space-1);
  color: var(--text-muted);
  font-size: 0.9rem;
}
.meal-preview {
  display: grid;
  gap: var(--space-1);
  margin-block: var(--space-2);
}
.meal-preview button {
  min-height: 44px;
  justify-self: start;
}

/* Cards for ingredients and preparation. */
.card {
  container-type: inline-size;
  position: relative;
  margin: var(--space-3) 0;
  /* The pencil tile sits 16 px from the top and the right edge (border included). */
  padding: 15px 20px var(--space-3);
  border: 1px solid var(--border);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 6px 18px rgb(107 76 154 / 14%);
}
/* A section open for editing: violet frame, narrower padding for the one-line rows. */
.card-editing {
  padding-inline: 12px;
  border: 1.5px solid var(--violet);
}
/* The longer title of an open section may wrap between words instead of widening the card. */
.card-editing .card-head h2 {
  flex: 1 1 8em;
  min-width: 0;
  overflow-wrap: break-word;
  white-space: normal;
}
.card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  /* Below the 44 px tile there is room before a line or the content follows. */
  margin-bottom: 10px;
  color: var(--violet-dark);
}
/* Room for the pencil tile, which is placed at the corner of the card. */
.card-head:has(.ghost-edit) {
  padding-right: 50px;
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
/* Icon button: pencil on a soft violet tile, 44 x 44, named by its aria-label. */
.ghost-edit {
  position: absolute;
  top: 15px;
  right: 15px;
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: 1px solid #e4d8ef;
  border-radius: 12px;
  background: #fbf8fd;
  color: var(--violet);
}
.ghost-edit:hover {
  background: var(--border);
}
.ghost-edit:focus-visible {
  outline: 3px solid var(--violet);
  outline-offset: 2px;
}
.missing-overview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.missing-filter {
  min-height: 44px;
  margin: 0;
}
.missing-filter[aria-pressed="true"] {
  background: var(--violet);
  color: #fff;
}
.match-hint {
  margin-block: var(--space-2);
  font-size: 1rem;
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
    column-gap: var(--space-2);
  }
  .card.card-editing {
    padding-inline: 12px;
  }
  .card-head h2 {
    font-size: 1rem;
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
  /* The nowrap title cannot make room: the pencil tile moves below it, at the right. */
  .card-head:has(.ghost-edit) {
    padding-right: 0;
  }
  .ghost-edit {
    position: static;
    margin-left: auto;
  }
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
}
</style>

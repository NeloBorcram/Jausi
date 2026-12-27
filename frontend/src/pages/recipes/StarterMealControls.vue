<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision } from "../../account/useSession";
import {
  starterRecipe,
  starterCatalogMessages,
} from "../../recipes/starterCatalog";
import { splitSteps } from "../../recipes/steps";
import HeroCard from "../../components/HeroCard.vue";
import AppIcon from "../../components/AppIcon.vue";
import RecipeThumbnail from "./RecipeThumbnail.vue";
import StarterVariantComparison from "./StarterVariantComparison.vue";
import { starterForCooking } from "../../recipes/cookingRecipe";
import { projectServings } from "../../recipes/servingProjection";
import CookingMode from "./CookingMode.vue";
import ServingPicker from "./ServingPicker.vue";
import RecipeShoppingAction from "../shopping/RecipeShoppingAction.vue";

const props = defineProps<{
  recipe: NonNullable<ReturnType<typeof starterRecipe>>;
  pantryIds?: ReadonlySet<number> | null;
  variantsEnabled: boolean;
  mealEnabled: boolean;
  canCopy: boolean;
}>();
const { t, locale } = useI18n();
const chosenId = ref(props.recipe.id);
const messages = computed(() => starterCatalogMessages(locale.value));
const source = computed(() => {
  if (
    props.variantsEnabled &&
    props.recipe.variants.some(({ id }) => chosenId.value === id)
  ) {
    return starterRecipe(chosenId.value, locale.value) ?? props.recipe;
  }
  return props.recipe;
});
const servings = ref(source.value.servings);
watch(source, (next, previous) => {
  if (next.id !== previous.id || next.servings !== previous.servings)
    servings.value = next.servings;
});
watch(
  [sessionRevision, () => props.variantsEnabled, () => props.mealEnabled],
  () => {
    chosenId.value = props.recipe.id;
    servings.value = props.recipe.servings;
  },
);
const projection = computed(() =>
  projectServings(
    starterForCooking(source.value),
    servings.value,
    locale.value,
  ),
);
const changed = computed(() => servings.value !== source.value.servings);
const meal = computed(() => ({
  ...projection.value.recipe,
  ...(changed.value
    ? {
        preparationReview: [
          t("recipes.meal.scaledReview"),
          ...(projection.value.needsReview
            ? [t("recipes.meal.unscaledReview")]
            : []),
        ].join(" "),
      }
    : {}),
}));
const missingIds = computed(() =>
  props.pantryIds == null
    ? null
    : new Set(
        meal.value.ingredients
          .filter(({ ingredientId }) => !props.pantryIds!.has(ingredientId))
          .map(({ ingredientId }) => ingredientId),
      ),
);
const missingOnly = ref(false);
watch(missingIds, (ids) => {
  if (!ids?.size) missingOnly.value = false;
});
const visibleIngredients = computed(() =>
  meal.value.ingredients.filter(
    ({ ingredientId }) =>
      !missingOnly.value || missingIds.value?.has(ingredientId),
  ),
);
const steps = computed(() => splitSteps(meal.value.instructions));
</script>

<template>
  <div class="starter-meal">
    <HeroCard tone="violet" variant="detail">
      <template #title>{{ recipe.name }}</template>
      <template #subtitle>{{ recipe.summary }}</template>
      <template #chip
        >{{ t("recipes.detail.minutesChip", { count: source.minutes }) }}
        {{ " · " }}
        {{ t("recipes.detail.servingsChip", { count: servings }) }}</template
      >
    </HeroCard>
    <section
      v-if="mealEnabled || (variantsEnabled && recipe.variants.length)"
      class="surface starter-meal__plan"
      :aria-label="t('recipes.meal.plan')"
    >
      <div
        v-if="variantsEnabled && recipe.variants.length"
        class="starter-meal__options"
        role="group"
        :aria-label="t('recipes.meal.version')"
      >
        <button
          type="button"
          class="btn-secondary"
          :aria-pressed="chosenId === recipe.id"
          @click="chosenId = recipe.id"
        >
          {{ t("recipes.meal.original") }}
        </button>
        <button
          v-for="variant in recipe.variants"
          :key="variant.id"
          type="button"
          class="btn-secondary"
          :aria-pressed="chosenId === variant.id"
          @click="chosenId = variant.id"
        >
          {{
            t(
              variant.diet === "vegan"
                ? "recipes.meal.vegan"
                : "recipes.meal.vegetarian",
            )
          }}
        </button>
      </div>
      <div v-if="source.id !== recipe.id" class="starter-meal__preview">
        <strong>{{ source.name }}</strong>
        <p>{{ source.summary }}</p>
      </div>
      <ServingPicker
        v-if="mealEnabled"
        v-model="servings"
        :original="source.servings"
      />
      <p v-if="changed">{{ t("recipes.meal.scaledReview") }}</p>
      <p v-if="changed && projection.needsReview">
        {{ t("recipes.meal.unscaledReview") }}
      </p>
      <template v-if="mealEnabled">
        <RecipeShoppingAction
          :enabled="true"
          :ingredients="meal.ingredients"
          :missing-ids="missingIds"
        />
        <CookingMode launch-in-hub :recipe="meal" :missing-ids="missingIds" />
      </template>
    </section>
    <section
      class="surface starter-meal__section"
      aria-labelledby="starter-ingredients"
    >
      <div class="starter-meal__section-head">
        <AppIcon name="basket" :size="24" />
        <h2 id="starter-ingredients">{{ t("recipes.detail.ingredients") }}</h2>
        <RouterLink
          v-if="canCopy"
          class="btn-secondary starter-meal__copy"
          :to="{ name: 'recipe-create', query: { starter: source.id } }"
          >{{ t("recipes.meal.editCopy") }}</RouterLink
        >
      </div>
      <template v-if="missingIds !== null">
        <div v-if="missingIds.size" class="starter-meal__options">
          <strong>{{
            t("matching.missingSummary", { count: missingIds.size })
          }}</strong>
          <button
            type="button"
            class="btn-secondary"
            :aria-pressed="missingOnly"
            @click="missingOnly = !missingOnly"
          >
            {{ t("recipes.detail.missingOnly") }}
          </button>
        </div>
        <p class="starter-meal__hint">
          {{
            missingIds.size
              ? t("recipes.detail.presenceHint")
              : t("matching.allPresent")
          }}
        </p>
      </template>
      <ul class="starter-meal__ingredients">
        <li
          v-for="line in visibleIngredients"
          :key="line.ingredientId"
          :class="{
            'starter-meal__missing': missingIds?.has(line.ingredientId),
          }"
        >
          <strong>{{ line.quantity }}</strong><span>{{ line.name }}</span>
          <span v-if="missingIds !== null" class="starter-meal__status">
            <template v-if="missingIds.has(line.ingredientId)">{{
              t("recipes.detail.ingredientMissing")
            }}</template>
            <template v-else
              ><span aria-hidden="true">{{
                t("recipes.detail.ingredientPresent")
              }}</span
              ><span class="visually-hidden">{{
                t("recipes.detail.inPantry")
              }}</span></template
            >
          </span>
        </li>
      </ul>
      <RecipeThumbnail :recipe-id="source.id" />
    </section>
    <section
      class="surface starter-meal__section"
      aria-labelledby="starter-preparation"
    >
      <div class="starter-meal__section-head">
        <AppIcon name="fork" :size="24" />
        <h2 id="starter-preparation">{{ t("recipes.detail.instructions") }}</h2>
      </div>
      <ol class="starter-meal__steps">
        <li v-for="(step, index) in steps" :key="index">{{ step }}</li>
      </ol>
    </section>
    <section
      v-if="variantsEnabled && recipe.variants.length"
      class="surface starter-meal__section"
      :aria-label="t('recipes.meal.version')"
    >
      <StarterVariantComparison
        v-for="variant in recipe.variants"
        :key="variant.id"
        :source-id="recipe.id"
        :variant-id="variant.id"
        :pantry-ids="pantryIds"
      />
      <p class="starter-meal__hint">{{ messages.dietHint }}</p>
    </section>
  </div>
</template>

<style scoped>
.starter-meal {
  min-width: 0;
}
.starter-meal__options {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.starter-meal__options button {
  min-height: 44px;
  margin: 0;
}
.starter-meal__options button[aria-pressed="true"] {
  background: var(--violet);
  color: white;
  border-color: var(--violet);
}
.starter-meal__preview {
  margin-block: var(--space-1);
}
.starter-meal__plan,
.starter-meal__section {
  margin-block: var(--space-3);
}
.starter-meal__section-head {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}
.starter-meal__section-head h2 {
  margin: 0;
  flex: 1;
  min-width: 0;
}
.starter-meal__copy {
  min-height: 44px;
  margin: 0;
  align-content: center;
}
.starter-meal__ingredients {
  list-style: none;
  margin: var(--space-2) 0;
  padding: 0;
}
.starter-meal__ingredients li {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
  gap: var(--space-2);
  padding: 10px 6px;
  border-bottom: 1px solid var(--border);
  overflow-wrap: anywhere;
}
.starter-meal__missing {
  background: var(--surface-muted, var(--surface));
}
.starter-meal__status {
  font-size: 0.9rem;
  font-weight: 600;
}
.starter-meal__hint {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.starter-meal__options {
  align-items: center;
}
.starter-meal__section :deep(.recipe-thumbnail) {
  max-width: 360px;
}
.starter-meal__steps {
  padding-inline-start: 1.5rem;
}
.starter-meal__steps li {
  padding-block: 8px;
  overflow-wrap: anywhere;
}
</style>

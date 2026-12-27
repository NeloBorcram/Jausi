<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision } from "../../account/useSession";
import { starterRecipe } from "../../recipes/starterCatalog";
import { starterForCooking } from "../../recipes/cookingRecipe";
import { projectServings } from "../../recipes/servingProjection";
import CookingMode from "./CookingMode.vue";
import ServingPicker from "./ServingPicker.vue";
import RecipeShoppingAction from "../shopping/RecipeShoppingAction.vue";

const props = defineProps<{
  recipe: NonNullable<ReturnType<typeof starterRecipe>>;
  pantryIds?: ReadonlySet<number> | null;
  variantsEnabled: boolean;
}>();
const { t, locale } = useI18n();
const chosenId = ref(props.recipe.id);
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
watch(sessionRevision, () => {
  chosenId.value = props.recipe.id;
  servings.value = props.recipe.servings;
});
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
</script>

<template>
  <div class="starter-meal">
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
    <ServingPicker v-model="servings" :original="source.servings" />
    <details v-if="changed || source.id !== recipe.id">
      <summary>{{ t("recipes.meal.ingredientsForMeal") }}</summary>
      <ul>
        <li v-for="line in meal.ingredients" :key="line.ingredientId">
          {{ line.name }} <strong>{{ line.quantity }}</strong>
        </li>
      </ul>
      <p v-if="changed">{{ t("recipes.meal.scaledReview") }}</p>
      <p v-if="changed && projection.needsReview">
        {{ t("recipes.meal.unscaledReview") }}
      </p>
    </details>
    <RecipeShoppingAction
      compact
      :enabled="true"
      :ingredients="meal.ingredients"
      :missing-ids="missingIds"
    />
    <CookingMode
      compact
      launch-in-hub
      :recipe="meal"
      :missing-ids="missingIds"
    />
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
.starter-meal details {
  margin-block: var(--space-1);
}
.starter-meal summary {
  cursor: pointer;
  min-height: 44px;
  align-content: center;
}
</style>

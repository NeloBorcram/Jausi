<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import oats from "../../assets/recipes/apple-oats.webp";
import pasta from "../../assets/recipes/tomato-pasta.webp";
import soup from "../../assets/recipes/lentil-soup.webp";
import omelette from "../../assets/recipes/spinach-omelette.webp";
import salad from "../../assets/recipes/chickpea-salad.webp";
import pancakes from "../../assets/recipes/banana-oat-pancakes.webp";
import bolognese from "../../assets/recipes/bolognese.webp";

const props = defineProps<{ recipeId: string | number }>();
const { t } = useI18n();
// Only use a known illustration for the appropriate curated recipe.
const photos: Record<string, string> = {
  "apple-oats": oats,
  "tomato-pasta": pasta,
  "lentil-soup": soup,
  "spinach-omelette": omelette,
  "chickpea-salad": salad,
  "banana-oat-pancakes": pancakes,
  "minced-meat-bolognese": bolognese,
};
const photo = computed(() => photos[String(props.recipeId)]);
</script>

<template>
  <figure v-if="photo" class="recipe-thumbnail">
    <img
      :src="photo"
      alt=""
      width="480"
      height="240"
      loading="lazy"
      decoding="async"
    />
    <figcaption>{{ t("recipes.illustration") }}</figcaption>
  </figure>
</template>

<style scoped>
.recipe-thumbnail {
  margin: 0 0 var(--space-1);
  min-width: 0;
}
.recipe-thumbnail img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 2 / 1;
  object-fit: cover;
  border-radius: 12px;
}
.recipe-thumbnail figcaption {
  font-size: 0.875rem;
  color: var(--text-muted);
  margin-top: 2px;
}
</style>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  starterCatalog,
  starterCatalogMessages,
} from "../../recipes/starterCatalog";

const { locale } = useI18n();
const messages = computed(() => starterCatalogMessages(locale.value));
const recipes = computed(() => starterCatalog(locale.value));
</script>

<template>
  <details class="starter-catalog surface">
    <summary>{{ messages.heading }}</summary>
    <p>{{ messages.intro }}</p>
    <div class="starter-catalog__grid">
      <article
        v-for="recipe in recipes"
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
      </article>
    </div>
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
</style>

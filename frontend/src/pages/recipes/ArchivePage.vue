<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { errorText } from "../../i18n";
import { useRecipeArchive } from "../../recipes/useRecipeArchive";

const { t } = useI18n();
const { recipes, loading, isEmpty, failure, load } = useRecipeArchive();
onMounted(load);
</script>

<template>
  <h1>{{ t("pages.archive.title") }}</h1>
  <p>
    <RouterLink :to="{ name: 'recipe-create' }">{{
      t("recipes.archive.create")
    }}</RouterLink>
  </p>
  <p v-if="failure" role="alert">{{ errorText(failure) }}</p>
  <p v-else-if="loading" role="status">{{ t("recipes.archive.loading") }}</p>
  <template v-else-if="isEmpty">
    <p>{{ t("recipes.archive.empty") }}</p>
    <p>{{ t("recipes.archive.createTip") }}</p>
  </template>
  <ul v-else>
    <li v-for="recipe in recipes" :key="recipe.id">
      <RouterLink :to="{ name: 'recipe', params: { id: recipe.id } }">
        {{ recipe.name }}
      </RouterLink>
    </li>
  </ul>
</template>

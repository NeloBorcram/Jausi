<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import type { components } from "../../api/schema";
import { errorText } from "../../i18n";

const { t } = useI18n();

// Placeholder: only shows that data arrives through the API client.
const recipes = ref<components["schemas"]["Recipe"][]>([]);
const error = ref("");
onMounted(async () => {
  const result = await request("get", "/recipes");
  if (result.ok) recipes.value = result.data;
  else error.value = errorText(result);
});
</script>

<template>
  <h1>{{ t("pages.archive.title") }}</h1>
  <p class="placeholder">{{ t("placeholder.comingWith", { issues: "#6" }) }}</p>
  <p v-if="error" role="alert">{{ error }}</p>
  <ul>
    <li v-for="recipe in recipes" :key="recipe.id">
      <RouterLink :to="{ name: 'recipe', params: { id: recipe.id } }">
        {{ recipe.name }}
      </RouterLink>
    </li>
  </ul>
</template>

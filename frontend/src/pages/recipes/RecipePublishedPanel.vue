<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { integrationRequest } from "../../api/client";
import type { components } from "../../api/schema";
import { alertText } from "../../i18n";
import { sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
const { t, locale } = useI18n();
const router = useRouter();
const recipes = ref<components["schemas"]["PublishedCatalogRecipe"][]>([]);
const error = ref("");
const busy = ref(false);
let generation = 0;
watch(
  sessionRevision,
  () => {
    generation++;
    recipes.value = [];
    error.value = "";
  },
  { flush: "sync" },
);
async function load() {
  const run = ++generation;
  const result = await integrationRequest("get", "/v1/catalog/recipes");
  if (run !== generation) return;
  if (result.ok) recipes.value = result.data;
  else error.value = alertText(result) ?? t("recipeIntegration.failed");
}
onMounted(load);
watch(locale, load);
async function copy(id: string) {
  const run = generation;
  busy.value = true;
  try {
    const result = await integrationRequest(
      "post",
      "/v1/catalog/recipes/{id}/copy",
      {
        params: { id },
      },
    );
    if (run !== generation) return;
    if (result.ok)
      await router.push({ name: "recipe", params: { id: result.data.id } });
    else
      error.value = alertText(result, "save") ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="surface integration-panel">
    <h2>{{ t("recipeIntegration.examples") }}</h2>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="!recipes.length">{{ t("recipeIntegration.noExamples") }}</p>
    <details v-for="item in recipes" :key="item.id">
      <summary>{{ item.recipe.name }}</summary>
      <ul>
        <li v-for="(line, index) in item.recipe.ingredients" :key="index">
          {{ line.name }} {{ line.quantity }}
        </li>
      </ul>
      <ol>
        <li v-for="(step, index) in item.recipe.steps" :key="index">
          {{ step }}
        </li>
      </ol>
      <button
        class="btn-primary"
        type="button"
        :disabled="busy || writesBlocked"
        @click="copy(item.id)"
      >
        {{ t("recipeIntegration.copy") }}
      </button>
    </details>
  </section>
</template>

<style scoped>
.integration-panel {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  min-width: 0;
}
.integration-panel details {
  overflow-wrap: anywhere;
}
</style>

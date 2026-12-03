<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { errorText } from "../../i18n";
import { useRecipeMatching } from "../../matching/useMatching";
import { useOfflineCopy } from "../../offline/offlineStatus";
import { useRecipeDetail } from "../../recipes/useRecipeDetail";

const { t } = useI18n();
const router = useRouter();
const id = Number(useRoute().params.id);
const {
  recipe,
  failure,
  offlineSince,
  confirmingDelete,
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
// A recipe that does not exist (or belongs to another account) gets its own view.
const notFound = computed(
  () =>
    failure.value?.kind === "error" && failure.value.error.code === "NOT_FOUND",
);
onMounted(() => {
  void load();
  void matching.load();
});

async function remove(): Promise<void> {
  if (await confirmDelete()) await router.push({ name: "archive" });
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
    <p v-if="failure" role="alert">{{ errorText(failure) }}</p>
    <p v-if="matching.failure.value && !failure" role="alert">
      {{ errorText(matching.failure.value) }}
    </p>
    <template v-if="recipe">
      <h1>{{ recipe.name }}</h1>
      <h2>{{ t("recipes.detail.ingredients") }}</h2>
      <ul>
        <li v-for="line in recipe.ingredients" :key="line.ingredientId">
          {{ line.name
          }}<template v-if="line.quantity">{{
            t("recipes.detail.quantityLine", { quantity: line.quantity })
          }}</template>
        </li>
      </ul>
      <template v-if="matching.matched.value?.missingCount != null">
        <p v-if="matching.allPresent.value">{{ t("matching.allPresent") }}</p>
        <template v-else>
          <h2>{{ t("matching.missingIngredients") }}</h2>
          <ul>
            <li
              v-for="item in matching.matched.value.missingIngredients"
              :key="item.ingredientId"
            >
              {{ item.name }}
            </li>
          </ul>
        </template>
      </template>
      <h2>{{ t("recipes.detail.instructions") }}</h2>
      <p class="recipe-instructions">{{ recipe.instructions }}</p>
      <p v-if="!shownSince && !confirmingDelete">
        <RouterLink :to="{ name: 'recipe-edit', params: { id } }">{{
          t("recipes.detail.edit")
        }}</RouterLink>
        <button type="button" @click="askDelete()">
          {{ t("recipes.detail.delete") }}
        </button>
      </p>
      <div
        v-else-if="!shownSince"
        role="alertdialog"
        aria-labelledby="delete-question"
      >
        <p id="delete-question">{{ t("recipes.delete.confirm") }}</p>
        <button type="button" @click="remove()">
          {{ t("recipes.delete.yes") }}
        </button>
        <button type="button" @click="cancelDelete()">
          {{ t("recipes.delete.no") }}
        </button>
      </div>
    </template>
    <p>
      <RouterLink :to="{ name: 'archive' }">{{
        t("recipes.detail.back")
      }}</RouterLink>
    </p>
  </template>
</template>

<style scoped>
/* Keep the line breaks of the instructions (US-05 AK 2). */
.recipe-instructions {
  white-space: pre-wrap;
}
</style>

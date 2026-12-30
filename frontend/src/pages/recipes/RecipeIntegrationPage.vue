<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useExperiencePathHints } from "../../account/experiencePaths";
import { writesBlocked } from "../../offline/offlineStatus";
import RecipeImportPanel from "./RecipeImportPanel.vue";
import RecipeTokenPanel from "./RecipeTokenPanel.vue";
import RecipeConnectionPanel from "./RecipeConnectionPanel.vue";
import RecipeEditorialPanel from "./RecipeEditorialPanel.vue";
import RecipePublishedPanel from "./RecipePublishedPanel.vue";
const { t } = useI18n();
const { visible } = useExperiencePathHints();
const enabled = computed(
  () =>
    visible("recipe-import") ||
    visible("recipe-external") ||
    visible("recipe-editorial") ||
    visible("recipe-editor"),
);
</script>
<template>
  <div class="integration-page">
    <RouterLink :to="{ name: 'archive' }">{{
      t("recipes.detail.toArchive")
    }}</RouterLink>
    <h1>{{ t("recipeIntegration.title") }}</h1>
    <p v-if="!enabled || writesBlocked" role="status">
      {{ t("recipeIntegration.unavailable") }}
    </p>
    <RecipeConnectionPanel v-if="!writesBlocked" />
    <template v-if="enabled && !writesBlocked">
      <RecipeImportPanel v-if="visible('recipe-import')" />
      <RecipeTokenPanel
        v-if="visible('recipe-external')"
        :editorial="visible('recipe-editor')"
      />
      <RecipeEditorialPanel
        v-if="visible('recipe-editor')"
        :publisher="visible('recipe-publisher')"
      />
      <RecipePublishedPanel v-if="visible('recipe-editorial')" />
    </template>
  </div>
</template>
<style>
.integration-page {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}
.integration-panel {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  min-width: 0;
}
.integration-panel textarea,
.integration-panel input[type="file"],
.integration-panel select {
  width: 100%;
  max-width: 100%;
  min-width: 0;
}
.integration-panel textarea {
  resize: vertical;
  font-family: monospace;
}
.integration-actions,
.integration-check {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.integration-check input {
  flex: 0 0 auto;
}
.integration-list {
  display: grid;
  gap: var(--space-2);
  padding-inline-start: var(--space-3);
}
.integration-list li,
.integration-result {
  display: grid;
  gap: var(--space-2);
  overflow-wrap: anywhere;
  min-width: 0;
}
.integration-panel details {
  overflow-wrap: anywhere;
}
</style>

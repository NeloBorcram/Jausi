<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { errorText } from "../../i18n";
import { useArchiveMatching } from "../../matching/useMatching";
import { useOfflineCopy } from "../../offline/offlineStatus";

const { t } = useI18n();
const {
  items,
  visible,
  loading,
  archiveEmpty,
  fullyMatchingOnly,
  noFullMatch,
  failure,
  offlineSince,
  load,
} = useArchiveMatching();
useOfflineCopy(() => offlineSince.value);
onMounted(load);
// Without recipes (e.g. the archive could not be loaded) there is nothing to list or filter.
const hasRecipes = computed(() => items.value.length !== 0);
// Without the pantry the filter cannot work, so it is disabled.
const pantryUnknown = computed(() => failure.value !== null);
</script>

<template>
  <h1>{{ t("pages.archive.title") }}</h1>
  <p v-if="!offlineSince">
    <RouterLink :to="{ name: 'recipe-create' }">{{
      t("recipes.archive.create")
    }}</RouterLink>
  </p>
  <p v-if="failure" role="alert">{{ errorText(failure) }}</p>
  <p v-if="loading" role="status">{{ t("recipes.archive.loading") }}</p>
  <template v-else-if="archiveEmpty">
    <p>{{ t("recipes.archive.empty") }}</p>
    <p v-if="!offlineSince">{{ t("recipes.archive.createTip") }}</p>
  </template>
  <template v-else-if="hasRecipes">
    <p>
      <label>
        <input
          v-model="fullyMatchingOnly"
          type="checkbox"
          :disabled="pantryUnknown"
        />
        {{ t("matching.filterFullyMatching") }}
      </label>
    </p>
    <p v-if="noFullMatch" role="status">{{ t("matching.noFullMatch") }}</p>
    <ul>
      <li v-for="item in visible" :key="item.recipe.id">
        <RouterLink :to="{ name: 'recipe', params: { id: item.recipe.id } }">
          {{ item.recipe.name }}
        </RouterLink>
        <span v-if="item.missingCount !== null">
          {{
            item.missingCount === 0
              ? t("matching.allThere")
              : t("matching.missingCount", { count: item.missingCount })
          }}
        </span>
      </li>
    </ul>
  </template>
</template>

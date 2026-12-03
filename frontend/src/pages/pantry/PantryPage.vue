<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import IngredientInput from "../../components/IngredientInput.vue";
import { errorText } from "../../i18n";
import { useOfflineCopy, writesBlocked } from "../../offline/offlineStatus";
import { usePantry } from "../../pantry/usePantry";

const { t } = useI18n();
const {
  items,
  loaded,
  isEmpty,
  failure,
  offlineSince,
  loading,
  load,
  retry,
  add,
  remove,
} = usePantry();
useOfflineCopy(() => offlineSince.value);

onMounted(load);

function alreadyThere(ingredient: { id: number; name: string }) {
  return items.value.some((item) => item.ingredientId === ingredient.id)
    ? t("pantry.alreadyThere", { name: ingredient.name })
    : undefined;
}
</script>

<template>
  <h1>{{ t("pages.pantry.title") }}</h1>
  <IngredientInput
    v-if="!writesBlocked"
    :refusal="alreadyThere"
    @select="add"
  />
  <p v-if="loading" role="status">{{ t("status.loading") }}</p>
  <p v-if="failure" role="alert">{{ errorText(failure) }}</p>
  <p v-if="failure && !loaded && !loading">
    <button type="button" @click="retry">{{ t("status.retry") }}</button>
  </p>
  <template v-if="isEmpty">
    <p>{{ t("pantry.empty") }}</p>
    <p v-if="!offlineSince">{{ t("pantry.emptyAdd") }}</p>
  </template>
  <ul v-else-if="items.length" :aria-label="t('pantry.list')">
    <li v-for="item in items" :key="item.ingredientId" class="pantry-item">
      <span>{{ item.name }}</span>
      <button
        v-if="!offlineSince"
        type="button"
        :aria-label="t('pantry.remove', { name: item.name })"
        @click="remove(item.ingredientId)"
      >
        {{ t("pantry.removeShort") }}
      </button>
    </li>
  </ul>
</template>

<style scoped>
.pantry-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 44px;
}
.pantry-item button {
  min-height: 44px;
  min-width: 44px;
}
</style>

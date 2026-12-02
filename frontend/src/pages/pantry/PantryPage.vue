<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import type { components } from "../../api/schema";
import { errorText } from "../../i18n";

const { t } = useI18n();

// Placeholder: only shows that data arrives through the API client.
const items = ref<components["schemas"]["PantryItem"][]>([]);
const error = ref("");
onMounted(async () => {
  const result = await request("get", "/pantry");
  if (result.ok) items.value = result.data;
  else error.value = errorText(result);
});
</script>

<template>
  <h1>{{ t("pages.pantry.title") }}</h1>
  <p class="placeholder">
    {{ t("placeholder.comingWith", { issues: "#2, #1, #3" }) }}
  </p>
  <p v-if="error" role="alert">{{ error }}</p>
  <ul>
    <li v-for="item in items" :key="item.ingredientId">{{ item.name }}</li>
  </ul>
</template>

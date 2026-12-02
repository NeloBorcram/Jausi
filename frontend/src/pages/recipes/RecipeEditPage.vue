<script setup lang="ts">
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <h1>{{ t("pages.recipeEdit.title") }}</h1>
  <p class="placeholder">{{ t("placeholder.comingWith", { issues: "#7" }) }}</p>
</template>

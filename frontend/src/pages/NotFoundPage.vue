<script setup lang="ts">
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <h1>{{ t("pages.notFound.title") }}</h1>
  <p>{{ t("pages.notFound.text") }}</p>
  <p>
    <RouterLink :to="{ name: 'pantry' }">{{
      t("pages.notFound.toPantry")
    }}</RouterLink>
  </p>
</template>

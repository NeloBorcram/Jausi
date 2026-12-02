<script setup lang="ts">
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <h1>{{ t("pages.privacy.title") }}</h1>
  <p class="placeholder">
    {{ t("placeholder.comingWith", { issues: "#14" }) }}
  </p>
</template>

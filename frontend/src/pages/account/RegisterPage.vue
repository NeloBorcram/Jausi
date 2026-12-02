<script setup lang="ts">
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<template>
  <h1>{{ t("pages.register.title") }}</h1>
  <p class="placeholder">
    {{ t("placeholder.comingWith", { issues: "#11" }) }}
  </p>
  <p>
    <RouterLink :to="{ name: 'privacy' }">
      {{ t("pages.register.privacyLink") }}
    </RouterLink>
  </p>
</template>

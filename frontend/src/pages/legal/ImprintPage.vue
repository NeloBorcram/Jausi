<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { legalText, renderLegal } from "../../legal";

const { t, locale } = useI18n();
const html = computed(() => renderLegal(legalText("imprint", locale.value)));
</script>

<template>
  <h1>{{ t("pages.imprint.title") }}</h1>
  <div class="legal" v-html="html" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { legalText, renderLegal } from "../../legal";

const { t, locale } = useI18n();
const html = computed(() => renderLegal(legalText("imprint", locale.value)));
</script>

<template>
  <section class="surface legal-card">
    <h1>{{ t("pages.imprint.title") }}</h1>
    <!-- html comes from the escaping renderer in src/legal; verified by legalPages.test.ts -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="legal" v-html="html" />
  </section>
</template>

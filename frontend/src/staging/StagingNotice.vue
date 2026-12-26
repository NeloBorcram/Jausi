<script setup lang="ts">
import { useI18n } from "vue-i18n";
import de from "../i18n/staging/de.json";
import en from "../i18n/staging/en.json";
import BuildVersion from "../components/BuildVersion.vue";
import { isStagingNoticeHost } from "./stagingNotice";

const { t: noticeText } = useI18n({ useScope: "local", messages: { de, en } });
const visible = isStagingNoticeHost(globalThis.location?.hostname);
</script>

<template>
  <aside
    v-if="visible"
    class="staging-notice"
    role="note"
    :aria-label="noticeText('title')"
  >
    <strong>{{ noticeText("title") }}</strong>
    <p>{{ noticeText("description") }}</p>
    <BuildVersion />
  </aside>
</template>

<style scoped>
.staging-notice {
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--missing-row-bg);
  color: var(--text);
  overflow-wrap: anywhere;
}
.staging-notice p {
  margin: 0;
}
</style>

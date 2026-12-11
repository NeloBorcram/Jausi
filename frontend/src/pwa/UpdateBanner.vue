<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { applyUpdate, dismiss, needRefresh } from "./updatePrompt";

const { t } = useI18n();
</script>

<template>
  <div v-if="needRefresh" class="update-banner" role="status">
    <span>{{ t("update.available") }}</span>
    <button type="button" @click="applyUpdate">{{ t("update.reload") }}</button>
    <button
      type="button"
      class="update-banner__close"
      :aria-label="t('update.close')"
      @click="dismiss"
    >
      <span aria-hidden="true">×</span>
    </button>
  </div>
</template>

<style scoped>
/* Fixed at the bottom; on phones above the navigation bar, so it covers no control. */
.update-banner {
  position: fixed;
  inset: auto var(--space-3) var(--space-3) var(--space-3);
  z-index: 20;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  max-width: 32rem;
  margin: 0 auto;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--text);
  color: #fff;
}
.update-banner > span {
  flex: 1;
}
.update-banner__close {
  min-width: 44px;
  min-height: 44px;
}
@media (max-width: 1023.98px) {
  .update-banner {
    bottom: calc(56px + var(--space-3) + env(safe-area-inset-bottom));
  }
}
</style>

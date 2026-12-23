<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useAdminAccess } from "../../account/useAdminAccess";
import AppIcon from "../../components/AppIcon.vue";

const { t } = useI18n();
const { allowed } = useAdminAccess();
</script>

<template>
  <section v-if="allowed" class="admin-page" aria-labelledby="admin-title">
    <h1 id="admin-title">{{ t("pages.admin.title") }}</h1>
    <div class="admin-card">
      <AppIcon name="shield" :size="28" aria-hidden="true" />
      <p>{{ t("pages.admin.noActions") }}</p>
      <RouterLink :to="{ name: 'account' }">
        {{ t("nav.backAccountLabel") }}
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.admin-page {
  max-width: 700px;
  margin-inline: auto;
}
.admin-card {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
  border: 1px solid var(--border);
  border-radius: var(--radius-card, 12px);
  padding: var(--space-4);
  background: var(--surface);
}
.admin-card p {
  margin: 0;
}
</style>

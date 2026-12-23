<script setup lang="ts">
import { onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { useAdminAccess } from "../../account/useAdminAccess";
import { createAdminAudit } from "../../account/useAdminAudit";
import { sessionRevision, useSession } from "../../account/useSession";
import { isOffline, request } from "../../api/client";
import { formatDateTime } from "../../i18n";
import AppIcon from "../../components/AppIcon.vue";

const { t, locale } = useI18n();
const { allowed, permissions } = useAdminAccess();
const {
  allowed: auditAllowed,
  rows,
  loading,
  status,
  refresh,
  invalidate,
} = createAdminAudit(
  useSession(),
  permissions,
  () => request("get", "/admin/audit"),
  sessionRevision,
  isOffline,
);
onUnmounted(invalidate);

function eventTime(value: string): string {
  return formatDateTime(
    new Date(value),
    locale.value === "en" ? "en" : "de",
    "UTC",
  );
}
</script>

<template>
  <section v-if="allowed" class="admin-page" aria-labelledby="admin-title">
    <h1 id="admin-title">{{ t("pages.admin.title") }}</h1>
    <div class="admin-card">
      <AppIcon name="shield" :size="28" aria-hidden="true" />
      <section v-if="auditAllowed" class="audit" aria-labelledby="audit-title">
        <h2 id="audit-title">{{ t("pages.admin.audit.title") }}</h2>
        <p>{{ t("pages.admin.audit.hint") }}</p>
        <button type="button" :disabled="loading" @click="refresh">
          {{ t("pages.admin.audit.load") }}
        </button>
        <div role="status">
          <p v-if="status === 'loading'">
            {{ t("pages.admin.audit.loading") }}
          </p>
          <p v-else-if="status === 'unavailable'">
            {{ t("pages.admin.audit.unavailable") }}
          </p>
          <p v-else-if="status === 'ready' && !rows.length">
            {{ t("pages.admin.audit.empty") }}
          </p>
        </div>
        <ol v-if="rows.length" class="audit-events">
          <li v-for="event in rows" :key="event.id">
            <dl>
              <dt>{{ t("pages.admin.audit.action") }}</dt>
              <dd>{{ t(`pages.admin.audit.actions.${event.action}`) }}</dd>
              <dt>{{ t("pages.admin.audit.time") }}</dt>
              <dd>
                <time :datetime="event.occurredAt">{{
                  eventTime(event.occurredAt)
                }}</time>
              </dd>
              <dt>{{ t("pages.admin.audit.actor") }}</dt>
              <dd>{{ event.actorAccountId }}</dd>
              <dt>{{ t("pages.admin.audit.target") }}</dt>
              <dd>
                {{ event.targetAccountId ?? t("pages.admin.audit.noTarget") }}
              </dd>
              <dt>{{ t("pages.admin.audit.outcome") }}</dt>
              <dd>{{ t(`pages.admin.audit.outcomes.${event.outcome}`) }}</dd>
            </dl>
          </li>
        </ol>
      </section>
      <p v-else>{{ t("pages.admin.noActions") }}</p>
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
.audit {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
  width: 100%;
  min-width: 0;
}
.audit h2 {
  margin: 0;
}
.audit-events {
  list-style: none;
  padding: 0;
  margin: 0;
  width: 100%;
}
.audit-events li {
  border-top: 1px solid var(--border);
  padding-block: var(--space-3);
}
.audit-events dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2);
  margin: 0;
}
.audit-events dt {
  font-weight: 600;
}
.audit-events dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>

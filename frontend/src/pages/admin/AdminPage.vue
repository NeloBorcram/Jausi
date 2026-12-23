<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useAdminAccess } from "../../account/useAdminAccess";
import { createAdminAudit } from "../../account/useAdminAudit";
import {
  createAdminUserDirectory,
  validUserQuery,
} from "../../account/useAdminUserDirectory";
import { sessionRevision, useSession } from "../../account/useSession";
import { isOffline, request } from "../../api/client";
import { formatDateTime } from "../../i18n";
import AppIcon from "../../components/AppIcon.vue";

const { t, locale } = useI18n();
const { allowed, permissions } = useAdminAccess();
const session = useSession();
const {
  allowed: auditAllowed,
  rows,
  loading,
  status,
  refresh,
  invalidate,
} = createAdminAudit(
  session,
  permissions,
  () => request("get", "/admin/audit"),
  sessionRevision,
  isOffline,
);
const {
  allowed: usersAllowed,
  rows: users,
  status: usersStatus,
  loading: usersLoading,
  truncated: usersTruncated,
  search: searchUsers,
  invalidate: clearUsers,
} = createAdminUserDirectory(
  session,
  permissions,
  (q, limit) => request("get", "/admin/users", { query: { q, limit } }),
  sessionRevision,
  isOffline,
);
const userQuery = ref("");
const queryValid = computed(() => validUserQuery(userQuery.value));
watch(userQuery, clearUsers, { flush: "sync" });
watch(
  [session.state, session.email, permissions, sessionRevision, isOffline],
  () => {
    userQuery.value = "";
  },
  { flush: "sync" },
);
onUnmounted(() => {
  invalidate();
  clearUsers();
  userQuery.value = "";
});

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
      <section v-if="usersAllowed" class="users" aria-labelledby="users-title">
        <h2 id="users-title">{{ t("pages.admin.users.title") }}</h2>
        <p>{{ t("pages.admin.users.hint") }}</p>
        <form
          class="users-search"
          autocomplete="off"
          @submit.prevent="searchUsers(userQuery)"
        >
          <label for="admin-user-query">{{
            t("pages.admin.users.searchLabel")
          }}</label>
          <div class="users-search-controls">
            <input
              id="admin-user-query"
              v-model="userQuery"
              type="search"
              autocomplete="off"
              maxlength="254"
              minlength="2"
              required
              aria-describedby="admin-user-query-hint"
            />
            <button type="submit" :disabled="!queryValid || usersLoading">
              {{ t("pages.admin.users.search") }}
            </button>
          </div>
          <p id="admin-user-query-hint" class="users-hint">
            {{ t("pages.admin.users.queryHint") }}
          </p>
        </form>
        <div role="status">
          <p v-if="usersStatus === 'loading'">
            {{ t("pages.admin.users.loading") }}
          </p>
          <p v-else-if="usersStatus === 'unavailable'">
            {{ t("pages.admin.users.unavailable") }}
          </p>
          <p v-else-if="usersStatus === 'ready' && !users.length">
            {{ t("pages.admin.users.empty") }}
          </p>
          <p v-if="usersTruncated">{{ t("pages.admin.users.truncated") }}</p>
        </div>
        <ul v-if="users.length" class="user-results">
          <li v-for="user in users" :key="user.accountId">
            <h3>{{ user.email }}</h3>
            <dl>
              <dt>{{ t("pages.admin.users.accountId") }}</dt>
              <dd>{{ user.accountId }}</dd>
              <dt>{{ t("pages.admin.users.status") }}</dt>
              <dd>
                {{
                  t(
                    user.enabled
                      ? "pages.admin.users.enabled"
                      : "pages.admin.users.disabled",
                  )
                }}
              </dd>
              <dt>{{ t("pages.admin.users.roles") }}</dt>
              <dd>
                {{
                  user.roles
                    .map((role) => t(`pages.admin.users.roleNames.${role}`))
                    .join(", ")
                }}
              </dd>
            </dl>
          </li>
        </ul>
      </section>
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
      <p v-if="!auditAllowed && !usersAllowed">
        {{ t("pages.admin.noActions") }}
      </p>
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
.audit,
.users {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
  width: 100%;
  min-width: 0;
}
.audit h2,
.users h2 {
  margin: 0;
}
.audit-events,
.user-results {
  list-style: none;
  padding: 0;
  margin: 0;
  width: 100%;
}
.audit-events li,
.user-results li {
  border-top: 1px solid var(--border);
  padding-block: var(--space-3);
}
.audit-events dl,
.user-results dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2);
  margin: 0;
}
.audit-events dt,
.user-results dt {
  font-weight: 600;
}
.audit-events dd,
.user-results dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.users-search {
  display: grid;
  gap: var(--space-2);
  width: 100%;
}

.users-search-controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.users-search-controls input {
  flex: 1 1 220px;
  min-width: 0;
}

.user-results h3 {
  margin: 0 0 var(--space-2);
  overflow-wrap: anywhere;
}
</style>

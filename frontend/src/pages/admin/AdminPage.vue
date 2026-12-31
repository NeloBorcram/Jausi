<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  canOpenAdminConsole,
  useAdminAccess,
} from "../../account/useAdminAccess";
import { createAdminAudit } from "../../account/useAdminAudit";
import {
  createAdminUserDirectory,
  validUserQuery,
} from "../../account/useAdminUserDirectory";
import { sessionRevision, useSession } from "../../account/useSession";
import { isOffline, request } from "../../api/client";
import { formatDateTime } from "../../i18n";
import AppIcon from "../../components/AppIcon.vue";
import BuildVersion from "../../components/BuildVersion.vue";
import AdminUserStatusPanel from "./AdminUserStatusPanel.vue";
import AdminUserRolePanel from "./AdminUserRolePanel.vue";
import AdminOperationsPanel from "./AdminOperationsPanel.vue";
import AdminMonitoringPanel from "./AdminMonitoringPanel.vue";
import AdminUserExperienceAccessPanel from "./AdminUserExperienceAccessPanel.vue";
import AdminPersonalAccessTokenPolicyPanel from "./AdminPersonalAccessTokenPolicyPanel.vue";
import AdminExperienceFlagsPanel from "./AdminExperienceFlagsPanel.vue";
import AdminCookingLayoutPanel from "./AdminCookingLayoutPanel.vue";
import AdminThemePolicyPanel from "./AdminThemePolicyPanel.vue";

const { t, locale } = useI18n();
const { allowed, permissions } = useAdminAccess();
const session = useSession();
const {
  allowed: auditAllowed,
  rows,
  visibleRows: visibleEvents,
  actionFilter,
  outcomeFilter,
  actorFilter,
  targetFilter,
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
  visibleRows: visibleUsers,
  resultSummary: userResultSummary,
  selectedAccountId,
  toggleAccount,
  statusFilter: userStatusFilter,
  roleFilter: userRoleFilter,
  status: usersStatus,
  loading: usersLoading,
  truncated: usersTruncated,
  search: searchUsers,
  browse,
  pageNumber,
  hasNext,
  hasPrevious,
  nextPage,
  previousPage,
  refreshPage,
  invalidate: clearUsers,
} = createAdminUserDirectory(
  session,
  permissions,
  (q, limit, after) =>
    request("get", "/admin/users", {
      query: q ? { q, limit, after } : { limit, after },
    }),
  sessionRevision,
  isOffline,
);
const userQuery = ref("");
const globalFeatureRevision = ref(0);
const userFeatureRevision = ref(0);
const userRoles = ["USER", "OWNER", "ADMIN", "MODERATOR", "DEV"] as const;
// Display only the verified permission response, never the token or profile claims.
const ownRoles = computed(() => {
  const grant = permissions.value;
  if (
    !allowed.value ||
    isOffline.value ||
    session.state.value !== "signedIn" ||
    !session.email.value ||
    !canOpenAdminConsole(grant)
  ) {
    return [];
  }
  const verified = new Set((grant as { roles: string[] }).roles);
  return userRoles.filter((role) => verified.has(role));
});
const managementCapabilities = computed(() => {
  const isOwner = ownRoles.value.includes("OWNER");
  if (!isOwner && !ownRoles.value.includes("ADMIN")) return [];
  const grant = permissions.value as Record<string, unknown>;
  return (["adminOperations", "adminActions", "adminRoles"] as const)
    .filter((key) => isOwner || key !== "adminOperations")
    .map((key) => ({ key, enabled: grant[key] === true }));
});
const owner = computed(() => ownRoles.value.includes("OWNER"));
const experienceVisible = computed(
  () => owner.value || ownRoles.value.includes("ADMIN"),
);
const operationsEnabled = computed(
  () =>
    owner.value &&
    (permissions.value as { adminOperations?: boolean } | null)
      ?.adminOperations === true,
);
const rolesEnabled = computed(
  () =>
    experienceVisible.value &&
    (permissions.value as { adminRoles?: boolean } | null)?.adminRoles === true,
);
const actionsEnabled = computed(
  () =>
    (permissions.value as { adminActions?: boolean } | null)?.adminActions ===
    true,
);
type Section =
  | "admin-access-title"
  | "users-title"
  | "audit-title"
  | "admin-features"
  | "admin-operations"
  | "admin-monitoring";
const sections = computed(() => [
  ...(ownRoles.value.length ? ["admin-access-title" as const] : []),
  ...(usersAllowed.value ? ["users-title" as const] : []),
  ...(experienceVisible.value ? ["admin-features" as const] : []),
  ...(auditAllowed.value ? ["audit-title" as const] : []),
  ...(experienceVisible.value ? ["admin-monitoring" as const] : []),
  ...(owner.value ? ["admin-operations" as const] : []),
]);
const selection = ref<Section | null>(null);
const activeSection = computed<Section | null>(() =>
  selection.value && sections.value.includes(selection.value)
    ? selection.value
    : usersAllowed.value
      ? "users-title"
      : auditAllowed.value
        ? "audit-title"
        : (sections.value[0] ?? null),
);
const accountChangeStatus = ref<
  "refreshing" | "refreshed" | "refreshFailed" | null
>(null);
let directorySequence = 0;
function resetDirectory() {
  directorySequence++;
  accountChangeStatus.value = null;
  clearUsers();
}
async function showUsers() {
  userQuery.value = "";
  directorySequence++;
  accountChangeStatus.value = null;
  await browse();
}
async function submitUserSearch() {
  directorySequence++;
  accountChangeStatus.value = null;
  await searchUsers(userQuery.value);
}
// A completed write is not a directory response. Re-read the server's view
// instead of optimistically changing roles or account status.
async function reloadChangedAccount(accountId: number) {
  if (!usersAllowed.value || selectedAccountId.value !== accountId) return;
  const run = ++directorySequence;
  const statusFilter = userStatusFilter.value;
  const roleFilter = userRoleFilter.value;
  accountChangeStatus.value = "refreshing";
  await refreshPage();
  if (run !== directorySequence || !usersAllowed.value) return;
  if (usersStatus.value !== "ready") {
    accountChangeStatus.value = "refreshFailed";
    return;
  }
  userStatusFilter.value = statusFilter;
  userRoleFilter.value = roleFilter;
  if (visibleUsers.value.some((user) => user.accountId === accountId)) {
    toggleAccount(accountId);
  }
  accountChangeStatus.value = "refreshed";
}
const auditActions = [
  "ROLE_CHANGE",
  "ACCOUNT_SUSPEND",
  "INVITATION_CREATE",
  "AUDIT_READ",
  "USER_DIRECTORY_READ",
] as const;
const auditOutcomes = ["SUCCESS", "FAILURE", "DENIED"] as const;
// Switch one visible workspace at a time without re-running the auth router guard.
async function focusSection(id: Section): Promise<void> {
  if (!sections.value.includes(id)) return;
  selection.value = id;
  await nextTick();
  if (activeSection.value !== id) return;
  const heading = document.getElementById(id);
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: "start" });
}

const queryValid = computed(() => validUserQuery(userQuery.value));
watch(userQuery, resetDirectory, { flush: "sync" });
watch(
  [session.state, session.email, permissions, sessionRevision, isOffline],
  () => {
    selection.value = null;
    resetDirectory();
    userQuery.value = "";
  },
  { flush: "sync" },
);
onUnmounted(() => {
  invalidate();
  resetDirectory();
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
    <header class="admin-header">
      <div class="admin-heading">
        <div class="admin-heading-icon">
          <AppIcon name="shield" :size="26" />
        </div>
        <h1 id="admin-title">{{ t("pages.admin.title") }}</h1>
      </div>
      <RouterLink class="admin-back" :to="{ name: 'account' }">
        <AppIcon name="chevron-left" :size="18" />
        {{ t("nav.backAccountLabel") }}
      </RouterLink>
    </header>
    <nav
      v-if="sections.length"
      class="admin-nav"
      :aria-label="t('pages.admin.navigation')"
    >
      <a
        v-if="ownRoles.length"
        href="#admin-access-title"
        :aria-current="
          activeSection === 'admin-access-title' ? 'page' : undefined
        "
        @click.prevent="focusSection('admin-access-title')"
      >
        <AppIcon name="shield" :size="20" />
        {{ t("pages.admin.overview") }}
      </a>
      <a
        v-if="usersAllowed"
        href="#users-title"
        :aria-current="activeSection === 'users-title' ? 'page' : undefined"
        @click.prevent="focusSection('users-title')"
      >
        <AppIcon name="user" :size="20" />
        {{ t("pages.admin.users.title") }}
      </a>
      <a
        v-if="experienceVisible"
        href="#admin-features"
        :aria-current="activeSection === 'admin-features' ? 'page' : undefined"
        @click.prevent="focusSection('admin-features')"
      >
        <AppIcon name="globe" :size="20" />
        {{ t("pages.admin.features") }}
      </a>
      <a
        v-if="auditAllowed"
        href="#audit-title"
        :aria-current="activeSection === 'audit-title' ? 'page' : undefined"
        @click.prevent="focusSection('audit-title')"
      >
        <AppIcon name="file-text" :size="20" />
        {{ t("pages.admin.audit.title") }}
      </a>
      <a
        v-if="experienceVisible"
        href="#admin-monitoring"
        :aria-current="
          activeSection === 'admin-monitoring' ? 'page' : undefined
        "
        @click.prevent="focusSection('admin-monitoring')"
      >
        <AppIcon name="shield" :size="20" />
        {{ t("pages.admin.monitoringTitle") }}
      </a>
      <a
        v-if="owner"
        href="#admin-operations"
        :aria-current="
          activeSection === 'admin-operations' ? 'page' : undefined
        "
        @click.prevent="focusSection('admin-operations')"
      >
        <AppIcon name="shield" :size="20" />
        {{ t("pages.admin.access.adminOperations") }}
      </a>
    </nav>
    <div class="admin-grid">
      <section
        v-if="ownRoles.length"
        v-show="activeSection === 'admin-access-title'"
        class="admin-access-summary admin-card"
        aria-labelledby="admin-access-title"
      >
        <h2 id="admin-access-title" tabindex="-1">
          {{ t("pages.admin.access.title") }}
        </h2>
        <ul class="admin-role-list" :aria-label="t('pages.admin.access.roles')">
          <li v-for="role in ownRoles" :key="role">
            {{ t(`pages.admin.users.roleNames.${role}`) }}
          </li>
        </ul>
        <ul
          v-if="usersAllowed || auditAllowed"
          class="admin-access-list"
          :aria-label="t('pages.admin.access.readOnly')"
        >
          <li v-if="usersAllowed">{{ t("pages.admin.access.users") }}</li>
          <li v-if="auditAllowed">{{ t("pages.admin.access.audit") }}</li>
        </ul>
        <ul v-if="managementCapabilities.length" class="admin-access-list">
          <li v-for="item in managementCapabilities" :key="item.key">
            {{
              t("pages.admin.access.capability", {
                label: t(`pages.admin.access.${item.key}`),
                status: t(
                  item.enabled
                    ? "pages.admin.access.on"
                    : "pages.admin.access.off",
                ),
              })
            }}
          </li>
        </ul>
        <p
          v-if="owner && (!rolesEnabled || !actionsEnabled)"
          class="capability-notice"
        >
          {{ t("pages.admin.access.disabledHint") }}
        </p>
        <p>{{ t("pages.admin.access.hint") }}</p>
        <BuildVersion />
      </section>
      <section
        v-if="usersAllowed"
        v-show="activeSection === 'users-title'"
        class="admin-card users"
        aria-labelledby="users-title"
      >
        <div class="section-heading">
          <h2 id="users-title" tabindex="-1">
            {{ t("pages.admin.users.title") }}
          </h2>
          <p>{{ t("pages.admin.users.hint") }}</p>
          <p
            v-if="owner && (!rolesEnabled || !actionsEnabled)"
            class="capability-notice"
          >
            {{ t("pages.admin.access.disabledHint") }}
          </p>
          <p
            v-else-if="
              ownRoles.includes('ADMIN') && (!actionsEnabled || !rolesEnabled)
            "
            class="capability-notice"
          >
            {{ t("pages.admin.access.delegatedHint") }}
          </p>
        </div>
        <form
          class="users-search"
          autocomplete="off"
          @submit.prevent="submitUserSearch"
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
          <button
            v-if="owner"
            type="button"
            class="btn-secondary browse-users"
            :disabled="usersLoading"
            @click="showUsers"
          >
            {{ t("pages.admin.browse") }}
          </button>
        </form>
        <div
          v-if="usersStatus === 'ready' && users.length"
          class="user-filter-group"
        >
          <p class="users-hint">{{ t("pages.admin.users.filterHint") }}</p>
          <div class="audit-filters">
            <div>
              <label for="user-status">{{
                t("pages.admin.users.status")
              }}</label>
              <select id="user-status" v-model="userStatusFilter">
                <option value="">
                  {{ t("pages.admin.users.allStatuses") }}
                </option>
                <option value="enabled">
                  {{ t("pages.admin.users.onlyEnabled") }}
                </option>
                <option value="disabled">
                  {{ t("pages.admin.users.onlyDisabled") }}
                </option>
              </select>
            </div>
            <div>
              <label for="user-role">{{ t("pages.admin.users.roles") }}</label>
              <select id="user-role" v-model="userRoleFilter">
                <option value="">{{ t("pages.admin.users.allRoles") }}</option>
                <option v-for="role in userRoles" :key="role" :value="role">
                  {{ t(`pages.admin.users.roleNames.${role}`) }}
                </option>
              </select>
            </div>
          </div>
        </div>
        <div role="status" class="admin-status">
          <p v-if="accountChangeStatus" class="capability-notice">
            {{ t(`pages.admin.users.${accountChangeStatus}`) }}
          </p>
          <p v-if="usersStatus === 'loading'">
            {{ t("pages.admin.users.loading") }}
          </p>
          <p v-else-if="usersStatus === 'unavailable'">
            {{ t("pages.admin.users.unavailable") }}
          </p>
          <p v-else-if="usersStatus === 'ready' && !users.length">
            {{ t("pages.admin.users.empty") }}
          </p>
          <p v-else-if="usersStatus === 'ready' && !visibleUsers.length">
            {{ t("pages.admin.users.noFilterMatches") }}
          </p>
          <p
            v-else-if="
              usersStatus === 'ready' && (userStatusFilter || userRoleFilter)
            "
          >
            {{
              t("pages.admin.users.filteredCount", {
                count: visibleUsers.length,
                total: users.length,
              })
            }}
          </p>
          <p v-else-if="usersStatus === 'ready'">
            {{
              t(
                "pages.admin.users.resultCount",
                { count: users.length },
                users.length,
              )
            }}
          </p>
          <p v-if="usersTruncated" class="admin-note">
            {{ t("pages.admin.users.truncated") }}
          </p>
        </div>
        <nav
          v-if="owner && (hasPrevious || hasNext)"
          class="users-pagination"
          :aria-label="t('pages.admin.users.pagination')"
        >
          <button
            type="button"
            class="btn-secondary"
            :disabled="!hasPrevious"
            @click="previousPage"
          >
            {{ t("pages.admin.users.previousPage") }}
          </button>
          <span>{{
            t("pages.admin.users.pageNumber", { page: pageNumber })
          }}</span>
          <button
            type="button"
            class="btn-secondary"
            :disabled="!hasNext"
            @click="nextPage"
          >
            {{ t("pages.admin.users.nextPage") }}
          </button>
        </nav>
        <section
          v-if="usersStatus === 'ready' && visibleUsers.length"
          class="user-result-summary"
          aria-labelledby="user-result-summary-title"
        >
          <h3 id="user-result-summary-title">
            {{ t("pages.admin.users.summaryTitle") }}
          </h3>
          <div class="user-result-counts">
            <p>
              {{
                t("pages.admin.users.summaryEnabled", {
                  count: userResultSummary.enabled,
                })
              }}
            </p>
            <p>
              {{
                t("pages.admin.users.summaryDisabled", {
                  count: userResultSummary.disabled,
                })
              }}
            </p>
          </div>
        </section>
        <ul v-if="visibleUsers.length" class="user-results">
          <li
            v-for="user in visibleUsers"
            :key="user.accountId"
            :data-enabled="user.enabled"
          >
            <div class="user-summary">
              <h3>{{ user.email }}</h3>
              <dl class="user-state">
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
            </div>
            <details :open="selectedAccountId === user.accountId">
              <summary
                :aria-label="
                  t('pages.admin.users.detailsFor', { email: user.email })
                "
                @click.prevent="toggleAccount(user.accountId)"
              >
                {{ t("pages.admin.users.details") }}
              </summary>
              <dl>
                <dt>{{ t("pages.admin.users.accountId") }}</dt>
                <dd>{{ user.accountId }}</dd>
              </dl>
              <AdminUserRolePanel
                v-if="selectedAccountId === user.accountId"
                :target="user"
                @changed="reloadChangedAccount(user.accountId)"
              />
              <AdminUserExperienceAccessPanel
                v-if="selectedAccountId === user.accountId"
                :key="userFeatureRevision"
                :target="user"
                @changed="globalFeatureRevision++"
              />
              <AdminUserStatusPanel
                v-if="selectedAccountId === user.accountId"
                :target="user"
                @changed="reloadChangedAccount(user.accountId)"
              />
            </details>
          </li>
        </ul>
      </section>
      <section
        v-if="auditAllowed"
        v-show="activeSection === 'audit-title'"
        class="admin-card audit"
        aria-labelledby="audit-title"
      >
        <div class="section-heading">
          <h2 id="audit-title" tabindex="-1">
            {{ t("pages.admin.audit.title") }}
          </h2>
          <p>{{ t("pages.admin.audit.hint") }}</p>
        </div>
        <button
          class="audit-load"
          type="button"
          :disabled="loading"
          @click="refresh"
        >
          {{
            t(
              status === "ready"
                ? "pages.admin.audit.refresh"
                : "pages.admin.audit.load",
            )
          }}
        </button>
        <div v-if="status === 'ready' && rows.length" class="audit-filters">
          <div>
            <label for="audit-action">{{
              t("pages.admin.audit.action")
            }}</label>
            <select id="audit-action" v-model="actionFilter">
              <option value="">
                {{ t("pages.admin.audit.allActions") }}
              </option>
              <option
                v-for="action in auditActions"
                :key="action"
                :value="action"
              >
                {{ t(`pages.admin.audit.actions.${action}`) }}
              </option>
            </select>
          </div>
          <div>
            <label for="audit-outcome">{{
              t("pages.admin.audit.outcome")
            }}</label>
            <select id="audit-outcome" v-model="outcomeFilter">
              <option value="">
                {{ t("pages.admin.audit.allOutcomes") }}
              </option>
              <option
                v-for="outcome in auditOutcomes"
                :key="outcome"
                :value="outcome"
              >
                {{ t(`pages.admin.audit.outcomes.${outcome}`) }}
              </option>
            </select>
          </div>
          <div>
            <label for="audit-actor-filter">{{
              t("pages.admin.audit.actorFilter")
            }}</label>
            <input
              id="audit-actor-filter"
              v-model="actorFilter"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              maxlength="16"
              aria-describedby="audit-filter-hint"
            />
          </div>
          <div>
            <label for="audit-target-filter">{{
              t("pages.admin.audit.targetFilter")
            }}</label>
            <input
              id="audit-target-filter"
              v-model="targetFilter"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              maxlength="16"
              aria-describedby="audit-filter-hint"
            />
          </div>
          <p id="audit-filter-hint" class="users-hint audit-filter-hint">
            {{ t("pages.admin.audit.filterHint") }}
          </p>
        </div>
        <div role="status" class="admin-status">
          <p v-if="status === 'loading'">
            {{ t("pages.admin.audit.loading") }}
          </p>
          <p v-else-if="status === 'unavailable'">
            {{ t("pages.admin.audit.unavailable") }}
          </p>
          <p v-else-if="status === 'ready' && !rows.length">
            {{ t("pages.admin.audit.empty") }}
          </p>
          <p v-else-if="status === 'ready' && !visibleEvents.length">
            {{ t("pages.admin.audit.noMatches") }}
          </p>
          <p v-else-if="status === 'ready'">
            {{
              t("pages.admin.audit.resultCount", {
                count: visibleEvents.length,
                total: rows.length,
              })
            }}
          </p>
        </div>
        <ol v-if="visibleEvents.length" class="audit-events">
          <li
            v-for="event in visibleEvents"
            :key="event.id"
            :data-outcome="event.outcome"
          >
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
      <div
        v-if="experienceVisible"
        v-show="activeSection === 'admin-features'"
        id="admin-features"
        tabindex="-1"
      >
        <AdminThemePolicyPanel v-if="activeSection === 'admin-features'" />
        <AdminCookingLayoutPanel v-if="activeSection === 'admin-features'" />
        <AdminPersonalAccessTokenPolicyPanel
          v-if="activeSection === 'admin-features'"
        />
        <AdminExperienceFlagsPanel
          :key="globalFeatureRevision"
          @changed="userFeatureRevision++"
        />
      </div>
      <AdminMonitoringPanel
        v-if="experienceVisible && activeSection === 'admin-monitoring'"
      />
      <section
        v-if="owner"
        v-show="activeSection === 'admin-operations'"
        id="admin-operations"
        tabindex="-1"
        class="admin-card"
      >
        <div class="section-heading">
          <h2>{{ t("pages.admin.access.adminOperations") }}</h2>
          <p>{{ t("pages.admin.operations.hint") }}</p>
        </div>
        <BuildVersion />
        <AdminOperationsPanel v-if="operationsEnabled" />
        <p v-else class="capability-notice" role="status">
          {{ t("pages.admin.operations.unavailable") }}
        </p>
      </section>
      <p v-if="activeSection === null" class="admin-card">
        {{ t("pages.admin.noActions") }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.admin-page {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.admin-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.admin-heading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.admin-heading {
  flex: 1 1 auto;
  max-width: 100%;
}
.admin-heading h1 {
  flex: 1 1 auto;
  max-width: none;
  word-break: normal;
  hyphens: none;
  font-size: clamp(1.15rem, 3vw, 1.65rem);
}
.users-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  justify-content: space-between;
  margin-block: var(--space-2);
}
.browse-users {
  justify-self: start;
}
#admin-features,
#admin-operations,
#admin-access-title {
  min-width: 0;
  scroll-margin-top: calc(var(--header-height) + var(--space-3));
}
.admin-card > h2 {
  margin: 0;
  font-size: 1.25rem;
}
.admin-heading-icon {
  display: inline-grid;
  place-items: center;
  flex: 0 0 48px;
  height: 48px;
  color: var(--violet-dark);
  background: #efe7f6;
  border-radius: 12px;
}

.admin-heading h1,
.section-heading h2 {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.section-heading h2 {
  font-size: 1.25rem;
  scroll-margin-top: calc(var(--header-height) + var(--space-3));
}

.section-heading p {
  margin-top: var(--space-2);
  color: var(--text-muted);
}

.admin-back,
.admin-nav a {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  padding: var(--space-2) 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius, 8px);
  background: var(--surface);
  text-decoration: none;
  color: var(--violet-dark);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.admin-back:hover,
.admin-nav a:hover {
  background: var(--ok-pill-bg);
}
.admin-nav a[aria-current="page"] {
  border-color: var(--violet-dark);
  background: var(--ok-pill-bg);
  color: var(--ok-text);
}
.admin-back svg,
.admin-nav svg {
  flex: none;
}

.admin-access-summary {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: clamp(0.75rem, 3vw, 1.25rem);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-card, 12px);
}

.admin-access-summary h2 {
  margin: 0;
  font-size: 1rem;
}

.admin-role-list,
.admin-access-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  padding: 0;
  margin: 0;
  list-style: none;
}

.admin-role-list li {
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  font-weight: 600;
}

.admin-access-list li,
.admin-access-summary p {
  color: var(--text-muted);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.admin-access-summary p {
  margin: 0;
}

.admin-nav {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  gap: var(--space-2);
}

.admin-grid {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  align-items: start;
}

.admin-card {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  padding: clamp(0.75rem, 3vw, 1.5rem);
  border: 1px solid var(--border);
  border-radius: var(--radius-card, 12px);
  background: var(--surface);
  box-shadow: 0 3px 12px rgb(48 33 61 / 5%);
}

.admin-card p {
  margin-bottom: 0;
  overflow-wrap: anywhere;
}

.admin-page button {
  margin: 0;
  min-width: 44px;
  white-space: normal;
  overflow-wrap: anywhere;
}

.admin-status {
  display: grid;
  gap: var(--space-1);
  font-size: 0.9375rem;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}

.admin-status p {
  margin: 0;
}

.admin-note {
  font-size: 0.875rem;
}

.audit-events,
.user-results {
  display: grid;
  list-style: none;
  gap: var(--space-2);
  padding: 0;
  margin: 0;
  min-width: 0;
}

.audit-events li,
.user-results li {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 0.75rem;
  min-width: 0;
}

.audit-events dl,
.user-results dl {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.3fr);
  gap: var(--space-2) var(--space-3);
  margin: 0;
  align-items: start;
  font-size: 0.9375rem;
}

.audit-events dt,
.user-results dt {
  color: var(--text-muted);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.audit-events dd,
.user-results dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-weight: 600;
}

/* The enabled state and outcome are always rendered as text; color is supplementary. */
.user-results .user-state dd:first-of-type,
.audit-events dd:last-child {
  justify-self: start;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius);
  background: #efe7f6;
  color: var(--violet-dark);
}

.user-results li[data-enabled="true"] .user-state dd:first-of-type,
.audit-events li[data-outcome="SUCCESS"] dd:last-child {
  background: var(--ok-pill-bg);
  color: var(--ok-text);
}

.user-results li[data-enabled="false"] .user-state dd:first-of-type,
.audit-events li:not([data-outcome="SUCCESS"]) dd:last-child {
  background: var(--missing-pill-bg);
  color: var(--missing-text);
}

.users-search {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.users-search label {
  margin: 0;
}

.users-hint {
  color: var(--text-muted);
  font-size: 0.875rem;
  margin: 0;
}

.users-search-controls,
.user-filter-group,
.audit-filters {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.users-search-controls input,
.audit-filters > div,
.audit-filters input,
.audit-filters select {
  min-width: 0;
}

.user-results h3 {
  margin: 0;
  font-weight: 700;
  font-size: 1rem;
  overflow-wrap: anywhere;
}

/* Counts describe only the currently displayed page, never the entire directory. */
.user-result-summary {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.user-result-summary h3 {
  margin: 0;
  font-size: 0.9375rem;
  overflow-wrap: anywhere;
}

.user-result-counts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  gap: var(--space-2);
}

.user-result-counts p {
  margin: 0;
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: 0.875rem;
  font-weight: 600;
}

.user-results summary {
  min-height: 44px;
  padding: var(--space-2) 0;
  color: var(--violet-dark);
  font-weight: 600;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.user-results details[open] {
  margin-top: var(--space-1);
}

.capability-notice {
  padding: var(--space-2) var(--space-3);
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  font-size: 0.9rem;
}

.user-summary {
  display: grid;
  gap: var(--space-2);
  align-items: start;
}
.user-results details[open] {
  border-top: 1px solid var(--border);
}
.user-results details {
  margin-top: var(--space-2);
}
.admin-card .section-heading > p:last-child {
  margin-bottom: 0;
}

@media (min-width: 480px) {
  .users-search-controls {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .audit-filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .audit-filter-hint {
    grid-column: 1 / -1;
  }
  .audit-load {
    justify-self: start;
  }
}

@media (min-width: 700px) {
  .user-summary {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-3);
  }
  .user-results .user-state {
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: center;
  }
}
@media (min-width: 1120px) {
  .admin-page {
    grid-template-columns: minmax(12rem, 15rem) minmax(0, 1fr);
    align-items: start;
  }
  .admin-header {
    grid-column: 1 / -1;
  }
  .admin-nav {
    grid-template-columns: minmax(0, 1fr);
  }
  .admin-nav a {
    padding-inline: 1rem;
  }
}
</style>

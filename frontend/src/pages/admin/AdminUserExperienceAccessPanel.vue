<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { createAdminUserExperienceAccess } from "../../account/adminUserExperienceAccess";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import { isDirectoryUser } from "../../account/useAdminUserDirectory";
import type { ExperienceFlagKey } from "../../account/experienceFlags";
import AdminBetaWelcomeStatus from "./AdminBetaWelcomeStatus.vue";
import en from "../../i18n/experience-flags/en.json";
import de from "../../i18n/experience-flags/de.json";

const props = defineProps<{ target: unknown }>();
const emit = defineEmits<{ changed: [] }>();
const target = computed(() => props.target);
const enabled = computed(
  () => isDirectoryUser(target.value) && target.value.enabled,
);
const { t: accessText } = useI18n({ useScope: "local", messages: { de, en } });
const id = useId();
const access = useAdminAccess();
const {
  allowed,
  status,
  betaMember,
  notificationOutcome,
  selectedFlags,
  refresh,
  canSetBeta,
  canSetSelected,
  setBeta,
  setSelected,
} = createAdminUserExperienceAccess(
  useSession(),
  access.permissions,
  target,
  {
    async loadFlags() {
      const result = await request("get", "/admin/experience-flags");
      return result.ok ? result.data : null;
    },
    async loadBeta() {
      const result = await request("get", "/admin/experience-beta");
      return result.ok ? result.data : null;
    },
    async saveBeta(body) {
      const result = await request("patch", "/admin/experience-beta", { body });
      return result.ok ? result.data : null;
    },
    async saveFlag(key, body) {
      const result = await request("patch", "/admin/experience-flags/{key}", {
        params: { key },
        body,
      });
      return result.ok ? result.data : null;
    },
  },
  sessionRevision,
  writesBlocked,
);
const labels: Record<ExperienceFlagKey, string> = {
  "preference-wizard": "preferenceWizard",
  "starter-catalog": "starterCatalog",
  "starter-variants": "starterVariants",
  "starter-pantry-matching": "starterPantryMatching",
  "pantry-quick-start": "pantryQuickStart",
  "shopping-list": "shoppingList",
  "shopping-guest": "shoppingGuest",
  household: "household",
};
const betaNotification = ref(true);
watch(
  [allowed, target, betaMember],
  () => {
    betaNotification.value = true;
  },
  { flush: "sync" },
);
const busy = computed(
  () => status.value === "loading" || status.value === "saving",
);
// Mount only for the selected account. Read its verified feature membership
// immediately instead of requiring a second click.
onMounted(() => {
  if (allowed.value) void refresh();
});
watch(
  [allowed, target, access.permissions, sessionRevision, writesBlocked],
  () => {
    if (allowed.value) void refresh();
  },
  { flush: "post", deep: true },
);
async function toggleBeta() {
  if (
    betaMember.value !== null &&
    (await setBeta(!betaMember.value, betaNotification.value))
  )
    emit("changed");
}
async function toggleSelected(key: ExperienceFlagKey, member: boolean) {
  if (await setSelected(key, !member)) emit("changed");
}
</script>

<template>
  <section v-if="allowed" class="user-experience-access" :aria-labelledby="id">
    <header class="access-header">
      <h4 :id="id">{{ accessText("accountAccessTitle") }}</h4>
      <button
        type="button"
        class="btn-secondary"
        :disabled="busy"
        @click="refresh"
      >
        {{ accessText("refresh") }}
      </button>
    </header>
    <p>{{ accessText("betaHint") }}</p>
    <p v-if="busy || status === 'error'" role="status">
      {{ accessText(status) }}
    </p>
    <template v-if="betaMember !== null">
      <p v-if="!enabled">{{ accessText("disabledAccountAccess") }}</p>
      <div class="access-row">
        <div>
          <strong>{{ accessText("betaTitle") }}</strong>
          <p>{{ accessText(betaMember ? "member" : "notMember") }}</p>
          <label v-if="!betaMember && enabled" class="beta-notification">
            <input
              v-model="betaNotification"
              type="checkbox"
              :disabled="!canSetBeta(true)"
            />
            <span>{{ accessText("notifyBeta") }}</span>
          </label>
        </div>
        <button
          type="button"
          class="btn-secondary"
          :disabled="!canSetBeta(!betaMember)"
          @click="toggleBeta"
        >
          {{ accessText(betaMember ? "removeBetaMember" : "addBetaMember") }}
        </button>
      </div>
      <p v-if="notificationOutcome" role="status" class="access-note">
        {{
          accessText(
            notificationOutcome === "unconfirmed"
              ? "betaNotificationUnconfirmed"
              : notificationOutcome.sent
                ? "betaNotificationAccepted"
                : notificationOutcome.failed
                  ? "betaNotificationFailure"
                  : "betaNotificationSkipped",
          )
        }}
      </p>
      <AdminBetaWelcomeStatus
        v-if="isDirectoryUser(target)"
        :key="`${target.accountId}:${betaMember}`"
        :target-id="target.accountId"
        :enabled="enabled"
      />
      <h5>{{ accessText("selectedAccessTitle") }}</h5>
      <p>{{ accessText("selectedAccessHint") }}</p>
      <p v-if="!selectedFlags.length">{{ accessText("noSelectedFeatures") }}</p>
      <div v-for="flag in selectedFlags" :key="flag.key" class="access-row">
        <div>
          <strong>{{ accessText(labels[flag.key]) }}</strong>
          <p>{{ accessText(flag.member ? "member" : "notMember") }}</p>
        </div>
        <button
          type="button"
          class="btn-secondary"
          :aria-label="
            accessText(
              flag.member ? 'removeFeatureAccess' : 'addFeatureAccess',
              {
                feature: accessText(labels[flag.key]),
              },
            )
          "
          :disabled="!canSetSelected(flag.key, !flag.member)"
          @click="toggleSelected(flag.key, flag.member)"
        >
          {{ accessText(flag.member ? "remove" : "addAccess") }}
        </button>
      </div>
      <p class="access-note">{{ accessText("accountAccessLimit") }}</p>
    </template>
  </section>
</template>

<style scoped>
.user-experience-access {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding-block: var(--space-3);
  border-top: 1px solid var(--border);
}
.user-experience-access :is(h4, h5, p) {
  margin: 0;
}
.access-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.user-experience-access button {
  min-height: 44px;
  white-space: normal;
}
.access-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.access-row p {
  margin: 0;
}
.beta-notification {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-height: 44px;
  cursor: pointer;
}
.beta-notification input {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
}
.access-note {
  font-size: 0.875rem;
}
</style>

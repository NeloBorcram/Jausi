<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { createAdminBetaWelcome } from "../../account/adminBetaWelcome";
import { canManageExperienceTargets } from "../../account/experienceFlags";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import en from "../../i18n/experience-flags/en.json";
import de from "../../i18n/experience-flags/de.json";

const props = defineProps<{ targetId: number; enabled: boolean }>();
const { t: welcomeText, locale } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const target = computed(() => props.targetId);
const enabled = computed(() => props.enabled);
const access = useAdminAccess();
const session = useSession();
const allowed = computed(
  () =>
    session.state.value === "signedIn" &&
    !!session.email.value &&
    !writesBlocked.value &&
    canManageExperienceTargets(access.permissions.value),
);
const { snapshot, phase, busy, canSend, confirmDuplicate, refresh, send } =
  createAdminBetaWelcome(target, allowed, enabled, sessionRevision, {
    async status(targetId) {
      const result = await request(
        "get",
        "/admin/experience-beta/{targetId}/welcome",
        {
          params: { targetId },
        },
      );
      return result.ok ? result.data : null;
    },
    async send(targetId, body) {
      const result = await request(
        "post",
        "/admin/experience-beta/{targetId}/welcome",
        {
          params: { targetId },
          body,
        },
      );
      return result.ok ? result.data : null;
    },
  });
onMounted(() => {
  if (allowed.value) void refresh();
});
watch(
  [allowed, target, enabled, sessionRevision],
  () => {
    if (allowed.value) void refresh();
  },
  { flush: "post" },
);

function date(value: string) {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
</script>

<template>
  <div v-if="allowed" class="welcome-status">
    <strong>{{ welcomeText("welcomeTitle") }}</strong>
    <p v-if="phase === 'loading'" role="status">{{ welcomeText("loading") }}</p>
    <p v-else-if="phase === 'error'" role="status">
      {{ welcomeText("welcomeStatusError") }}
    </p>
    <p v-else-if="phase === 'unconfirmed'" role="status">
      {{ welcomeText("welcomeUnconfirmedRequest") }}
    </p>
    <p v-else-if="phase === 'sending'" role="status">
      {{ welcomeText("welcomeSending") }}
    </p>
    <template v-if="snapshot">
      <p>
        {{
          welcomeText(
            snapshot.relayConfigured
              ? "welcomeRelayConfigured"
              : "welcomeRelayUnavailable",
          )
        }}
      </p>
      <template v-if="snapshot.member">
        <p v-if="snapshot.lastAttempt" role="status">
          {{ welcomeText(`welcome${snapshot.lastAttempt.outcome}`) }}
        </p>
        <p v-if="snapshot.lastAttempt">
          <time :datetime="snapshot.lastAttempt.attemptedAt">{{
            welcomeText("welcomeLastAttemptAt", {
              date: date(snapshot.lastAttempt.attemptedAt),
            })
          }}</time>
        </p>
        <p v-else>{{ welcomeText("welcomeNotRequested") }}</p>
        <p v-if="snapshot.retryAfter">
          {{
            welcomeText("welcomeRetryAfter", {
              date: date(snapshot.retryAfter),
            })
          }}
        </p>
        <label
          v-if="snapshot.requiresConfirmation && snapshot.canSend && enabled"
          class="confirm"
        >
          <input v-model="confirmDuplicate" type="checkbox" :disabled="busy" />
          <span>{{ welcomeText("welcomeDuplicateConfirmation") }}</span>
        </label>
      </template>
      <p v-else>{{ welcomeText("welcomeNoMembership") }}</p>
    </template>
    <div class="welcome-actions">
      <button
        type="button"
        class="btn-secondary"
        :disabled="busy"
        @click="refresh"
      >
        {{ welcomeText("welcomeRefreshStatus") }}
      </button>
      <button
        v-if="snapshot?.member && enabled"
        type="button"
        class="btn-secondary"
        :disabled="!canSend"
        @click="send"
      >
        {{ welcomeText(snapshot.lastAttempt ? "welcomeRetry" : "welcomeSend") }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.welcome-status {
  min-width: 0;
  display: grid;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 8px);
}
.welcome-status p {
  margin: 0;
  overflow-wrap: anywhere;
}
.welcome-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.welcome-actions button {
  min-height: 44px;
  white-space: normal;
}
.confirm {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
}
.confirm input {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
}
</style>

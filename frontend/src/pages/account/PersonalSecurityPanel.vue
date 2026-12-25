<script setup lang="ts">
import { nextTick, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { createPersonalSessions } from "../../account/personalSessions";
import { createPersonalSessionRevocation } from "../../account/personalSessionRevocation";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { formatDateTime } from "../../i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/session-revocation/de.json";
import en from "../../i18n/session-revocation/en.json";

const { t, locale } = useI18n();
const { t: revocationText } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const {
  rows,
  allowed,
  status,
  truncated,
  canRevokeOthers,
  refresh,
  invalidate,
} = createPersonalSessions(
  useSession(),
  async () => {
    const result = await request("get", "/account/sessions");
    return result.ok ? result.data : null;
  },
  sessionRevision,
  writesBlocked,
);
const revocation = createPersonalSessionRevocation(
  useSession(),
  async () => {
    const result = await request("post", "/account/sessions/revoke-others", {
      body: {},
    });
    return result.ok ? result.data : null;
  },
  sessionRevision,
  writesBlocked,
  canRevokeOthers,
);
const { status: revocationStatus, revokedCount } = revocation;
const cancelButton = ref<HTMLButtonElement | null>(null);
async function requestRevocation(): Promise<void> {
  revocation.requestConfirmation();
  await nextTick();
  cancelButton.value?.focus();
}
onUnmounted(() => {
  invalidate();
  revocation.invalidate();
});
</script>

<template>
  <div class="security-panel">
    <p>{{ t("personalSecurity.hint") }}</p>
    <button
      type="button"
      :disabled="!allowed || status === 'loading'"
      @click="refresh"
    >
      {{
        t(
          status === "ready"
            ? "personalSecurity.refresh"
            : "personalSecurity.show",
        )
      }}
    </button>
    <p v-if="status === 'loading'" role="status">
      {{ t("personalSecurity.loading") }}
    </p>
    <p v-else-if="status === 'unavailable'" role="status">
      {{ t("personalSecurity.unavailable") }}
    </p>
    <template v-else-if="status === 'ready'">
      <p v-if="rows.length === 0" role="status">
        {{ t("personalSecurity.empty") }}
      </p>
      <ul v-else class="session-list">
        <li v-for="(row, index) in rows" :key="index">
          <strong>{{
            t(
              row.current
                ? "personalSecurity.current"
                : "personalSecurity.other",
            )
          }}</strong>
          <span>
            {{ t("personalSecurity.lastActive") }}
            <time :datetime="row.lastActiveAt">
              {{
                formatDateTime(
                  new Date(row.lastActiveAt),
                  locale === "en" ? "en" : "de",
                )
              }}
            </time>
          </span>
        </li>
      </ul>
      <p v-if="truncated" role="status">
        {{ t("personalSecurity.truncated") }}
      </p>
      <section v-if="canRevokeOthers" class="revocation-controls">
        <button
          v-if="revocationStatus !== 'confirming'"
          type="button"
          class="btn-secondary"
          :disabled="
            !revocation.allowed.value || revocationStatus === 'submitting'
          "
          @click="requestRevocation"
        >
          {{ revocationText("start") }}
        </button>
        <template v-if="revocationStatus === 'confirming'">
          <strong>{{ revocationText("confirmation") }}</strong>
          <p>{{ revocationText("explanation") }}</p>
          <div class="revocation-buttons">
            <button
              type="button"
              class="btn-danger"
              @click="revocation.confirm"
            >
              {{ revocationText("confirm") }}
            </button>
            <button
              ref="cancelButton"
              type="button"
              class="btn-secondary"
              @click="revocation.cancel"
            >
              {{ revocationText("cancel") }}
            </button>
          </div>
        </template>
        <p v-if="revocationStatus === 'submitting'" role="status">
          {{ revocationText("submitting") }}
        </p>
        <p v-else-if="revocationStatus === 'success'" role="status">
          {{ revocationText("success", { count: revokedCount ?? 0 }) }}
        </p>
        <p v-else-if="revocationStatus === 'unavailable'" role="alert">
          {{ revocationText("unavailable") }}
        </p>
      </section>
    </template>
    <p>{{ t("personalSecurity.logoutHint") }}</p>
  </div>
</template>

<style scoped>
.security-panel {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
}
.revocation-controls,
.revocation-buttons {
  display: grid;
  gap: var(--space-2);
}
.security-panel p {
  margin: 0;
  overflow-wrap: anywhere;
}
.security-panel button {
  min-height: 44px;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  margin: 0;
}
.session-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--space-2);
}
.session-list li {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: var(--space-2);
  display: grid;
  gap: var(--space-1);
  overflow-wrap: anywhere;
}
</style>

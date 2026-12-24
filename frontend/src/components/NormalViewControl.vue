<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useAdminAccess } from "../account/useAdminAccess";
import { createNormalView } from "../account/useNormalView";
import { sessionRevision, useSession } from "../account/useSession";
import { isOffline, request } from "../api/client";

const { t } = useI18n();
const admin = useAdminAccess();
const online = () => typeof navigator !== "undefined" && navigator.onLine;
const view = createNormalView(
  useSession(),
  async () => {
    if (!online()) return null;
    const result = await request("get", "/auth/normal-view");
    return result?.ok ? result.data : null;
  },
  async (enabled) => {
    if (!online()) return false;
    const result = await request("post", "/auth/normal-view", {
      body: { enabled },
    });
    return result?.ok === true;
  },
  admin.invalidate,
  admin.refresh,
  sessionRevision,
  isOffline,
);
const { status, working, failed } = view;
function reconnect() {
  void view.refresh();
}
onMounted(() => {
  reconnect();
  window.addEventListener("offline", view.invalidate);
  window.addEventListener("online", reconnect);
});
onBeforeUnmount(() => {
  view.invalidate();
  window.removeEventListener("offline", view.invalidate);
  window.removeEventListener("online", reconnect);
});
</script>

<template>
  <div
    v-if="failed || (status?.available && (status.enabled || status.canEnter))"
    class="normal-view-control"
    :aria-busy="working"
  >
    <template v-if="failed">
      <p role="status">{{ t("normalView.failed") }}</p>
      <button type="button" :disabled="working" @click="view.refresh">
        {{ t("normalView.retry") }}
      </button>
    </template>
    <template v-else-if="status">
      <p>
        {{ t(status.enabled ? "normalView.active" : "normalView.privileged") }}
      </p>
      <button
        v-if="status.canEnter || status.canRestore"
        type="button"
        :disabled="working"
        @click="view.change(!status.enabled)"
      >
        {{ t(status.enabled ? "normalView.restore" : "normalView.enter") }}
      </button>
      <p v-else-if="status.enabled" class="normal-view-hint">
        {{ t("normalView.reauthenticate") }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.normal-view-control {
  margin: var(--space-2) var(--space-3);
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.normal-view-control p {
  margin: 0;
  padding: var(--space-1);
  font-size: 0.875rem;
  color: var(--text);
  overflow-wrap: anywhere;
}
.normal-view-control button {
  width: 100%;
  min-height: 48px;
  margin-top: var(--space-1);
  padding: var(--space-1);
  border: 1px solid var(--violet);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.normal-view-control button:disabled {
  opacity: 0.65;
  cursor: wait;
}
.normal-view-hint {
  color: var(--text-muted);
}
</style>

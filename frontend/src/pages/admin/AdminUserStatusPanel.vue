<script setup lang="ts">
import { computed, nextTick, onUnmounted, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { createAdminUserStatus } from "../../account/adminUserStatus";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/admin-actions/de.json";
import en from "../../i18n/admin-actions/en.json";

const props = defineProps<{ target: unknown }>();
const emit = defineEmits<{ changed: [] }>();
const target = computed(() => props.target);
const { t: actionText } = useI18n({ useScope: "local", messages: { de, en } });
const id = useId();
const actionButton = useTemplateRef<HTMLButtonElement>("actionButton");
const cancelButton = useTemplateRef<HTMLButtonElement>("cancelButton");
const { allowed, status, prepare, cancel, confirm, invalidate } =
  createAdminUserStatus(
    useSession(),
    useAdminAccess().permissions,
    target,
    async (accountId, enabled) => {
      const result = await request("post", "/admin/users/{targetId}/status", {
        params: { targetId: accountId },
        body: { enabled },
      });
      // Error responses are never proof that a remote side effect did not happen.
      return result.ok ? result.data : null;
    },
    sessionRevision,
    writesBlocked,
  );
const isEnabled = computed(
  () =>
    !!target.value &&
    typeof target.value === "object" &&
    (target.value as Record<string, unknown>).enabled === true,
);

async function openConfirmation(): Promise<void> {
  prepare(!isEnabled.value);
  await nextTick();
  if (status.value === "confirming") cancelButton.value?.focus();
}

async function cancelConfirmation(): Promise<void> {
  cancel();
  await nextTick();
  if (status.value === "idle") actionButton.value?.focus();
}

async function applyChange(): Promise<void> {
  await confirm();
  if (status.value === "complete") emit("changed");
}
onUnmounted(invalidate);
</script>

<template>
  <section
    v-if="allowed"
    class="admin-actions"
    :aria-labelledby="id + '-title'"
  >
    <h4 :id="id + '-title'">{{ actionText("title") }}</h4>
    <p>{{ actionText("hint") }}</p>
    <template v-if="status === 'idle'">
      <button
        ref="actionButton"
        type="button"
        :class="isEnabled ? 'btn-danger' : 'btn-secondary'"
        @click="openConfirmation"
      >
        {{ actionText(isEnabled ? "suspend" : "resume") }}
      </button>
    </template>
    <div
      v-else-if="status === 'confirming'"
      role="group"
      :aria-labelledby="id + '-confirmation'"
    >
      <p :id="id + '-confirmation'">
        {{ actionText(isEnabled ? "confirmSuspend" : "confirmResume") }}
      </p>
      <button type="button" class="btn-danger" @click="applyChange">
        {{ actionText("confirm") }}
      </button>
      <button
        ref="cancelButton"
        type="button"
        class="btn-secondary"
        @click="cancelConfirmation"
      >
        {{ actionText("cancel") }}
      </button>
    </div>
    <p v-else role="status">{{ actionText(status) }}</p>
  </section>
</template>

<style scoped>
.admin-actions {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-3);
  padding-block: var(--space-3);
  border-top: 1px solid var(--border);
}
.admin-actions p,
.admin-actions h4 {
  margin: 0;
  overflow-wrap: anywhere;
}
.admin-actions button {
  min-height: 44px;
  max-width: 100%;
  white-space: normal;
}
.admin-actions [role="group"] {
  display: grid;
  gap: var(--space-2);
}
</style>

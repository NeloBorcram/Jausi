<script setup lang="ts">
import { computed, nextTick, onUnmounted, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { isDirectoryUser } from "../../account/useAdminUserDirectory";
import { createAdminUserRoles } from "../../account/adminUserRoles";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/admin-roles/de.json";
import en from "../../i18n/admin-roles/en.json";
const props = defineProps<{ target: unknown }>();
const emit = defineEmits<{ changed: [] }>();
const target = computed(() => props.target),
  id = useId();
const { t: roleText } = useI18n({ useScope: "local", messages: { de, en } });
const enabled = computed(
  () => isDirectoryUser(target.value) && target.value.enabled,
);
const roles = ["ADMIN", "MODERATOR", "DEV", "OWNER"] as const;
const { t: appText } = useI18n({ useScope: "global" });
const cancelButton = useTemplateRef<HTMLButtonElement>("cancelButton");
function roleName(role: string) {
  return appText(`pages.admin.users.roleNames.${role}`);
}
const {
  allowed,
  availableRoles,
  selection,
  status,
  prepare,
  cancel,
  confirm,
  invalidate,
} = createAdminUserRoles(
  useSession(),
  useAdminAccess().permissions,
  target,
  async (targetId, role, granted) => {
    const response = await request("post", "/admin/users/{targetId}/roles", {
      params: { targetId },
      body: { role: role as (typeof roles)[number], granted },
    });
    return response.ok ? response.data : null;
  },
  sessionRevision,
  writesBlocked,
);
function hasRole(role: string): boolean {
  return (
    !!target.value &&
    typeof target.value === "object" &&
    Array.isArray((target.value as { roles?: unknown }).roles) &&
    (target.value as { roles: string[] }).roles.includes(role)
  );
}
async function openConfirmation(role: string) {
  prepare(role, !hasRole(role));
  await nextTick();
  if (status.value === "confirming") cancelButton.value?.focus();
}
async function applyChange() {
  await confirm();
  if (status.value === "complete") emit("changed");
}
onUnmounted(invalidate);
</script>
<template>
  <section
    v-if="allowed"
    :aria-labelledby="id + '-roles'"
    class="role-controls"
  >
    <h4 :id="id + '-roles'">{{ roleText("title") }}</h4>
    <p>{{ roleText("hint") }}</p>
    <template v-if="status === 'idle'">
      <div v-for="role in availableRoles" :key="role" class="role-row">
        <div>
          <strong>{{ roleName(role) }}</strong>
          <p>{{ roleText(hasRole(role) ? "assigned" : "notAssigned") }}</p>
        </div>
        <button
          type="button"
          class="btn-secondary"
          :disabled="!enabled && !hasRole(role)"
          @click="openConfirmation(role)"
        >
          {{
            roleText(hasRole(role) ? "revoke" : "grant", {
              role: roleName(role),
            })
          }}
        </button>
      </div>
    </template>
    <div
      v-else-if="status === 'confirming'"
      role="group"
      :aria-label="roleText('confirmation')"
    >
      <p>
        {{ roleText("confirmation") }}
        <strong v-if="selection">{{
          roleText(selection.granted ? "grant" : "revoke", {
            role: roleName(selection.role),
          })
        }}</strong>
      </p>
      <button type="button" class="btn-danger" @click="applyChange">
        {{ roleText("confirm") }}
      </button>
      <button
        ref="cancelButton"
        type="button"
        class="btn-secondary"
        @click="cancel"
      >
        {{ roleText("cancel") }}
      </button>
    </div>
    <p v-else role="status">{{ roleText(status) }}</p>
  </section>
</template>
<style scoped>
.role-controls {
  display: grid;
  gap: var(--space-2);
  margin-block: var(--space-3);
  padding-block: var(--space-3);
  border-top: 1px solid var(--border);
}
.role-controls :is(h4, p) {
  margin: 0;
}
.role-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.role-row p {
  color: var(--text-muted);
  font-size: 0.875rem;
}
.role-controls button {
  min-height: 44px;
  white-space: normal;
}
</style>

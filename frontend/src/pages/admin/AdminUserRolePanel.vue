<script setup lang="ts">
import { computed, onUnmounted, useId } from "vue";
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
const target = computed(() => props.target),
  id = useId();
const { t: roleText } = useI18n({ useScope: "local", messages: { de, en } });
const enabled = computed(
  () => isDirectoryUser(target.value) && target.value.enabled,
);
const roles = ["OWNER", "ADMIN", "MODERATOR", "DEV"] as const;
const { allowed, selection, status, prepare, cancel, confirm, invalidate } =
  createAdminUserRoles(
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
      <button
        v-for="role in roles"
        :key="role"
        type="button"
        class="btn-secondary"
        :disabled="!enabled && !hasRole(role)"
        @click="prepare(role, !hasRole(role))"
      >
        {{ roleText(hasRole(role) ? "revoke" : "grant", { role }) }}
      </button>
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
            role: selection.role,
          })
        }}</strong>
      </p>
      <button type="button" class="btn-danger" @click="confirm">
        {{ roleText("confirm") }}
      </button>
      <button type="button" class="btn-secondary" @click="cancel">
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
  margin-top: var(--space-3);
}
.role-controls button {
  min-height: 44px;
  white-space: normal;
}
</style>

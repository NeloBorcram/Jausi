<script setup lang="ts">
import { computed, onUnmounted, ref, watch, useId } from "vue";
import { useI18n } from "vue-i18n";
import { createAdminOperations } from "../../account/adminOperations";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/admin-operations/de.json";
import en from "../../i18n/admin-operations/en.json";
const { t: operationsText } = useI18n({
    useScope: "local",
    messages: { de, en },
  }),
  id = useId();
const { permissions } = useAdminAccess();
const allowed = computed(() => {
  const p = permissions.value as {
    adminOperations?: unknown;
    roles?: unknown;
  } | null;
  return (
    !writesBlocked.value &&
    p?.adminOperations === true &&
    Array.isArray(p.roles) &&
    p.roles.includes("OWNER")
  );
});
const confirmed = ref(false);
const { snapshot, status, load, retry, invalidate } = createAdminOperations(
  async () => {
    if (!allowed.value) return null;
    const response = await request("get", "/admin/operations");
    return response.ok ? response.data : null;
  },
  async (operationId) => {
    if (!allowed.value) return null;
    const response = await request(
      "post",
      "/admin/operations/deletions/{operationId}/retry",
      { params: { operationId }, body: { confirmed: true } },
    );
    return response.ok ? response.data : null;
  },
  sessionRevision,
);
watch(
  [allowed, permissions, writesBlocked],
  () => {
    invalidate();
    confirmed.value = false;
  },
  { flush: "sync" },
);
watch(
  status,
  () => {
    confirmed.value = false;
  },
  { flush: "sync" },
);
onUnmounted(invalidate);
</script>
<template>
  <section
    v-if="allowed"
    :aria-labelledby="id + '-operations'"
    class="operations"
  >
    <h2 :id="id + '-operations'">{{ operationsText("title") }}</h2>
    <p>{{ operationsText("hint") }}</p>
    <button
      type="button"
      class="btn-secondary"
      :disabled="status === 'loading' || status === 'saving'"
      @click="load"
    >
      {{ operationsText("refresh") }}
    </button>
    <p v-if="status !== 'idle' && status !== 'ready'" role="status">
      {{ operationsText(status) }}
    </p>
    <template v-if="snapshot">
      <p v-if="!snapshot.administrative.length && !snapshot.deletions.length">
        {{ operationsText("empty") }}
      </p>
      <p v-for="entry in snapshot.administrative" :key="entry.operationId">
        {{
          operationsText("administrative", {
            id: entry.operationId,
            action: entry.action,
            target: entry.targetId,
          })
        }}
      </p>
      <div v-for="entry in snapshot.deletions" :key="entry.operationId">
        <p>
          {{
            operationsText("deletion", {
              id: entry.operationId,
              target: entry.targetId,
            })
          }}
        </p>
        <template v-if="snapshot.canRetryDeletion">
          <label
            ><input v-model="confirmed" type="checkbox" />{{
              operationsText("confirmation")
            }}</label
          >
          <button
            type="button"
            class="btn-danger"
            :disabled="!confirmed"
            @click="retry(entry.operationId, confirmed)"
          >
            {{ operationsText("retry") }}
          </button>
        </template>
      </div>
      <h3 v-if="snapshot.deletionEvents.length">
        {{ operationsText("history") }}
      </h3>
      <ul v-if="snapshot.deletionEvents.length">
        <li v-for="(entry, index) in snapshot.deletionEvents" :key="index">
          {{
            operationsText("event", {
              time: entry.occurredAt,
              phase: operationsText("phases." + entry.phase),
              operation: entry.operationId,
            })
          }}
        </li>
      </ul>
    </template>
  </section>
</template>
<style scoped>
.operations {
  display: grid;
  gap: var(--space-3);
  padding: clamp(0.75rem, 3vw, 1.5rem);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-card, 12px);
  overflow-wrap: anywhere;
}
.operations :is(h2, h3, p, ul) {
  margin: 0;
}
.operations h2 {
  font-size: 1.25rem;
}
.operations button {
  min-height: 44px;
  white-space: normal;
}
</style>

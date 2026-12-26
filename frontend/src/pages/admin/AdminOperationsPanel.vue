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
const confirmedOperation = ref<string | null>(null);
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
    confirmedOperation.value = null;
  },
  { flush: "sync" },
);
watch(
  status,
  () => {
    confirmedOperation.value = null;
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
            ><input
              type="checkbox"
              :checked="confirmedOperation === entry.operationId"
              @change="
                confirmedOperation = ($event.target as HTMLInputElement).checked
                  ? entry.operationId
                  : null
              "
            />{{ operationsText("confirmation") }}</label
          >
          <button
            type="button"
            class="btn-danger"
            :disabled="confirmedOperation !== entry.operationId"
            @click="
              retry(entry.operationId, confirmedOperation === entry.operationId)
            "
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
  padding-block: var(--space-3);
  border-top: 1px solid var(--border);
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
  justify-self: start;
}
.operations > div {
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  display: grid;
  gap: var(--space-2);
}
</style>

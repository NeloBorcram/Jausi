<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision } from "../../account/useSession";
import { isOffline, request, type ResponseData } from "../../api/client";
import de from "../../i18n/admin-monitoring/de.json";
import en from "../../i18n/admin-monitoring/en.json";

const { t: monitoringText, locale } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const { permissions } = useAdminAccess();
const snapshot = ref<ResponseData<"/admin/monitoring", "get"> | null>(null);
const host = computed(() => snapshot.value?.host ?? null);
const status = ref<"idle" | "loading" | "ready" | "unavailable">("idle");
let generation = 0;
function invalidate() {
  generation++;
  snapshot.value = null;
  status.value = "idle";
}
watch([permissions, sessionRevision, isOffline], invalidate, { flush: "sync" });
onUnmounted(invalidate);
onMounted(refresh);

async function refresh() {
  if (isOffline.value) return;
  const operation = ++generation;
  snapshot.value = null;
  status.value = "loading";
  try {
    const response = await request("get", "/admin/monitoring");
    if (operation !== generation) return;
    if (response.ok) {
      snapshot.value = response.data;
      status.value = "ready";
    } else {
      status.value = "unavailable";
    }
  } catch {
    if (operation === generation) status.value = "unavailable";
  }
}

function bytes(value: number) {
  return new Intl.NumberFormat(locale.value, {
    maximumFractionDigits: 2,
  }).format(value / 1024 ** 3);
}
function size(used: number, total: number) {
  return monitoringText("size", { used: bytes(used), total: bytes(total) });
}
function date(value: string) {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
</script>

<template>
  <section class="admin-card monitoring" aria-labelledby="admin-monitoring">
    <h2 id="admin-monitoring" tabindex="-1">{{ monitoringText("title") }}</h2>
    <p>{{ monitoringText("hint") }}</p>
    <div class="monitoring-actions">
      <button
        type="button"
        class="btn-secondary"
        :disabled="status === 'loading' || isOffline"
        @click="refresh"
      >
        {{ monitoringText("refresh") }}
      </button>
      <a
        href="https://jausi.at/status/"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ monitoringText("publicStatus") }}
      </a>
    </div>
    <p v-if="status === 'loading' || status === 'unavailable'" role="status">
      {{ monitoringText(status) }}
    </p>
    <template v-if="snapshot">
      <dl class="monitoring-grid">
        <div>
          <dt>{{ monitoringText("uptime") }}</dt>
          <dd>
            {{
              monitoringText("duration", {
                value: Math.floor(snapshot.uptimeSeconds / 60),
              })
            }}
          </dd>
        </div>
        <div>
          <dt>{{ monitoringText("heap") }}</dt>
          <dd>{{ size(snapshot.heapUsedBytes, snapshot.heapMaxBytes) }}</dd>
        </div>
      </dl>
      <template v-if="host">
        <p>{{ monitoringText("checked", { value: date(host.checkedAt) }) }}</p>
        <dl class="monitoring-grid">
          <div>
            <dt>{{ monitoringText("cpu") }}</dt>
            <dd>{{ monitoringText("percent", { value: host.cpuPercent }) }}</dd>
          </div>
          <div>
            <dt>{{ monitoringText("memory") }}</dt>
            <dd>{{ size(host.memoryUsedBytes, host.memoryTotalBytes) }}</dd>
          </div>
          <div>
            <dt>{{ monitoringText("disk") }}</dt>
            <dd>{{ size(host.diskUsedBytes, host.diskTotalBytes) }}</dd>
          </div>
        </dl>
        <h3>{{ monitoringText("services") }}</h3>
        <ul class="monitoring-list">
          <li v-for="service in host.services" :key="service.id">
            <span>{{ monitoringText("service." + service.id) }}</span>
            <span>{{ monitoringText("state." + service.state) }}</span>
          </li>
        </ul>
        <h3>{{ monitoringText("backups") }}</h3>
        <ul class="monitoring-list">
          <li v-for="backup in host.backups" :key="backup.id">
            <span>{{ monitoringText("service." + backup.id) }}</span>
            <span>
              {{
                backup.lastVerifiedAt
                  ? date(backup.lastVerifiedAt)
                  : monitoringText("unknown")
              }}
            </span>
          </li>
        </ul>
      </template>
      <p v-else role="status">{{ monitoringText("hostUnavailable") }}</p>
    </template>
  </section>
</template>

<style scoped>
.monitoring {
  display: grid;
  gap: var(--space-3);
  border-top: 1px solid var(--border);
  padding-top: var(--space-3);
}
.monitoring :is(h2, h3, p, dl, ul, dd) {
  margin: 0;
}
.monitoring-actions,
.monitoring-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}
.monitoring-grid > div {
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  flex: 1 1 150px;
}
.monitoring-grid dd {
  font-weight: 600;
}
.monitoring-list {
  padding-inline-start: 0;
  list-style: none;
}
.monitoring-list li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2);
  padding-block: var(--space-1);
}
</style>

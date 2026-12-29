<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision } from "../../account/useSession";
import { isOffline, request, type ResponseData } from "../../api/client";
import de from "../../i18n/admin-monitoring/de.json";
import en from "../../i18n/admin-monitoring/en.json";

const { t, locale } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const { permissions } = useAdminAccess();
const snapshot = ref<ResponseData<"/admin/monitoring", "get"> | null>(null);
const status = ref<"idle" | "loading" | "ready" | "unavailable">("idle");
let generation = 0;
function invalidate() {
  generation++;
  snapshot.value = null;
  status.value = "idle";
}
watch([permissions, sessionRevision, isOffline], invalidate, { flush: "sync" });
onUnmounted(invalidate);

async function refresh() {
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
function date(value: string) {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
</script>

<template>
  <section class="monitoring" aria-labelledby="admin-monitoring-title">
    <h3 id="admin-monitoring-title">{{ t("title") }}</h3>
    <p>{{ t("hint") }}</p>
    <div class="monitoring-actions">
      <button
        type="button"
        class="btn-secondary"
        :disabled="status === 'loading' || isOffline"
        @click="refresh"
      >
        {{ t("refresh") }}
      </button>
      <a
        href="https://jausi.at/status/"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ t("publicStatus") }}
      </a>
    </div>
    <p v-if="status === 'loading' || status === 'unavailable'" role="status">
      {{ t(status) }}
    </p>
    <template v-if="snapshot">
      <dl class="monitoring-grid">
        <div>
          <dt>{{ t("uptime") }}</dt>
          <dd>
            {{ Math.floor(snapshot.uptimeSeconds / 60) }} {{ t("minutes") }}
          </dd>
        </div>
        <div>
          <dt>{{ t("heap") }}</dt>
          <dd>
            {{ bytes(snapshot.heapUsedBytes) }} /
            {{ bytes(snapshot.heapMaxBytes) }} GiB
          </dd>
        </div>
      </dl>
      <template v-if="snapshot.host">
        <p>{{ t("checked") }} {{ date(snapshot.host.checkedAt) }}</p>
        <dl class="monitoring-grid">
          <div>
            <dt>{{ t("cpu") }}</dt>
            <dd>{{ snapshot.host.cpuPercent }}%</dd>
          </div>
          <div>
            <dt>{{ t("memory") }}</dt>
            <dd>
              {{ bytes(snapshot.host.memoryUsedBytes) }} /
              {{ bytes(snapshot.host.memoryTotalBytes) }} GiB
            </dd>
          </div>
          <div>
            <dt>{{ t("disk") }}</dt>
            <dd>
              {{ bytes(snapshot.host.diskUsedBytes) }} /
              {{ bytes(snapshot.host.diskTotalBytes) }} GiB
            </dd>
          </div>
        </dl>
        <h4>{{ t("services") }}</h4>
        <ul class="monitoring-list">
          <li v-for="service in snapshot.host.services" :key="service.id">
            {{ t("service." + service.id) }}:
            {{ t("state." + service.state) }}
          </li>
        </ul>
        <h4>{{ t("backups") }}</h4>
        <ul class="monitoring-list">
          <li v-for="backup in snapshot.host.backups" :key="backup.id">
            {{ t("service." + backup.id) }}:
            {{
              backup.lastVerifiedAt
                ? date(backup.lastVerifiedAt)
                : t("unknown")
            }}
          </li>
        </ul>
      </template>
      <p v-else role="status">{{ t("hostUnavailable") }}</p>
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
.monitoring :is(h3, h4, p, dl, ul, dd) {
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
  padding-inline-start: var(--space-4);
}
</style>

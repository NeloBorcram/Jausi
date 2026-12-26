<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import {
  canManageExperienceFlags,
  parseExperienceFlags,
  type ExperienceFlag,
  type ExperienceAudience,
} from "../../account/experienceFlags";
import en from "../../i18n/experience-flags/en.json";
import de from "../../i18n/experience-flags/de.json";

const { t: flagsText, locale } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const id = useId();
const { permissions, allowed } = useAdminAccess();
const canManage = computed(
  () =>
    allowed.value &&
    !writesBlocked.value &&
    (permissions.value as { adminExperienceFlags?: unknown } | null)
      ?.adminExperienceFlags === true &&
    canManageExperienceFlags(permissions.value),
);
const rows = ref<ExperienceFlag[]>([]);
const choice = ref<ExperienceAudience>("NONE");
const status = ref<"idle" | "loading" | "saving" | "saved" | "error">("idle");
const wasVisible = ref(false);
let generation = 0;
const flag = computed(() => rows.value[0]);
const options: ExperienceAudience[] = ["NONE", "NEW", "ALL"];

function clear() {
  generation++;
  rows.value = [];
  choice.value = "NONE";
  status.value = "idle";
  wasVisible.value = false;
}

async function refresh() {
  if (!canManage.value) return;
  const run = ++generation;
  status.value = "loading";
  rows.value = [];
  try {
    const response = await request("get", "/admin/experience-flags");
    if (run !== generation || !canManage.value) return;
    const data = response.ok ? parseExperienceFlags(response.data) : null;
    if (data === null) {
      status.value = "error";
      return;
    }
    rows.value = data;
    wasVisible.value = data.length > 0;
    choice.value = flag.value?.audience ?? "NONE";
    status.value = "idle";
  } catch {
    if (run === generation) status.value = "error";
  }
}

async function save() {
  const prior = flag.value;
  if (
    !canManage.value ||
    !prior ||
    status.value === "saving" ||
    choice.value === prior.audience
  )
    return;
  const desired = choice.value;
  const run = ++generation;
  status.value = "saving";
  try {
    const response = await request("patch", "/admin/experience-flags/{key}", {
      params: { key: prior.key },
      body: { audience: desired, revision: prior.revision },
    });
    if (run !== generation || !canManage.value) return;
    const data = response.ok ? parseExperienceFlags([response.data]) : null;
    if (
      !data?.length ||
      data[0].audience !== desired ||
      data[0].revision !== prior.revision + 1
    ) {
      rows.value = [];
      status.value = "error";
      return;
    }
    rows.value = data;
    status.value = "saved";
  } catch {
    if (run === generation) {
      rows.value = [];
      status.value = "error";
    }
  }
}

watch(
  [canManage, permissions, sessionRevision],
  () => {
    clear();
    if (canManage.value) void refresh();
  },
  { immediate: true, flush: "sync" },
);
onUnmounted(clear);

function activationDate(value: string) {
  return (
    new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value)) + " UTC"
  );
}
</script>

<template>
  <section
    v-if="canManage && wasVisible"
    :aria-labelledby="id"
    class="experience-flags surface"
  >
    <h2 :id="id">{{ flagsText("title") }}</h2>
    <p>{{ flagsText("description") }}</p>
    <div v-if="flag">
      <h3>{{ flagsText("preferenceWizard") }}</h3>
      <p>
        {{ flagsText("configured", { audience: flagsText(flag.audience) }) }}
      </p>
      <p v-if="flag.audience === 'NEW' && flag.enabledAt">
        {{ flagsText("newSince", { date: activationDate(flag.enabledAt) }) }}
      </p>
      <label :for="id + '-audience'">{{ flagsText("audience") }}</label>
      <select
        :id="id + '-audience'"
        v-model="choice"
        :disabled="status === 'saving'"
      >
        <option v-for="option in options" :key="option" :value="option">
          {{ flagsText(option) }}
        </option>
      </select>
      <button
        type="button"
        class="btn-primary"
        :disabled="choice === flag.audience || status === 'saving'"
        @click="save"
      >
        {{ flagsText("save") }}
      </button>
    </div>
    <button
      type="button"
      class="btn-secondary"
      :disabled="status === 'loading' || status === 'saving'"
      @click="refresh"
    >
      {{ flagsText("refresh") }}
    </button>
    <p v-if="status !== 'idle'" role="status">{{ flagsText(status) }}</p>
  </section>
</template>

<style scoped>
.experience-flags {
  display: grid;
  gap: 0.75rem;
  padding: 1rem;
}
.experience-flags select {
  display: block;
  width: 100%;
  max-width: 24rem;
  margin-block: 0.5rem 0.75rem;
}
.experience-flags button {
  justify-self: start;
}
</style>

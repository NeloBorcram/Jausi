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
  type ExperienceFlagKey,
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
const choices = ref<Partial<Record<ExperienceFlagKey, ExperienceAudience>>>({});
const statusKey = ref<ExperienceFlagKey | null>(null);
const status = ref<"idle" | "loading" | "saving" | "saved" | "error">("idle");
const wasVisible = ref(false);
let generation = 0;
const options: ExperienceAudience[] = ["NONE", "NEW", "ALL"];
const labels: Record<ExperienceFlagKey, string> = {
  "preference-wizard": "preferenceWizard",
  "starter-catalog": "starterCatalog",
  "starter-variants": "starterVariants",
  "starter-pantry-matching": "starterPantryMatching",
  "pantry-quick-start": "pantryQuickStart",
};
const busy = computed(
  () => status.value === "loading" || status.value === "saving",
);

function canSave(flag: ExperienceFlag): boolean {
  const desired = choices.value[flag.key];
  return (
    canManage.value &&
    !busy.value &&
    desired !== undefined &&
    options.includes(desired) &&
    desired !== flag.audience &&
    flag.revision < Number.MAX_SAFE_INTEGER
  );
}

function clear() {
  generation++;
  rows.value = [];
  choices.value = {};
  statusKey.value = null;
  status.value = "idle";
  wasVisible.value = false;
}

async function refresh() {
  if (!canManage.value || busy.value) return;
  const run = ++generation;
  status.value = "loading";
  statusKey.value = null;
  rows.value = [];
  choices.value = {};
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
    choices.value = Object.fromEntries(
      data.map((row) => [row.key, row.audience]),
    );
    status.value = "idle";
  } catch {
    if (run === generation) status.value = "error";
  }
}

async function save(key: ExperienceFlagKey) {
  const prior = rows.value.find((row) => row.key === key);
  const desired = choices.value[key];
  if (!prior || desired === undefined || !canSave(prior)) return;
  const run = ++generation;
  statusKey.value = key;
  status.value = "saving";
  try {
    const response = await request("patch", "/admin/experience-flags/{key}", {
      // The generated key type is widened together with the server registry.
      params: {
        key: prior.key,
      },
      body: { audience: desired, revision: prior.revision },
    });
    if (run !== generation || !canManage.value) return;
    const data = response.ok ? parseExperienceFlags([response.data]) : null;
    const confirmed = data?.[0];
    if (
      !confirmed ||
      confirmed.key !== key ||
      confirmed.audience !== desired ||
      confirmed.revision !== prior.revision + 1
    ) {
      rows.value = [];
      choices.value = {};
      statusKey.value = null;
      status.value = "error";
      return;
    }
    // A confirmed change belongs to exactly one path. Keep the others and their drafts.
    rows.value = rows.value.map((row) => (row.key === key ? confirmed : row));
    choices.value[key] = confirmed.audience;
    status.value = "saved";
  } catch {
    if (run === generation && canManage.value) {
      rows.value = [];
      choices.value = {};
      statusKey.value = null;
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
    <div v-for="flag in rows" :key="flag.key" class="experience-flags__row">
      <h3>{{ flagsText(labels[flag.key]) }}</h3>
      <p>
        {{ flagsText("configured", { audience: flagsText(flag.audience) }) }}
      </p>
      <p v-if="flag.audience === 'NEW' && flag.enabledAt">
        {{ flagsText("newSince", { date: activationDate(flag.enabledAt) }) }}
      </p>
      <label :for="id + '-' + flag.key + '-audience'">
        {{ flagsText("audienceFor", { feature: flagsText(labels[flag.key]) }) }}
      </label>
      <select
        :id="id + '-' + flag.key + '-audience'"
        v-model="choices[flag.key]"
        :disabled="busy"
      >
        <option v-for="option in options" :key="option" :value="option">
          {{ flagsText(option) }}
        </option>
      </select>
      <button
        type="button"
        class="btn-primary"
        :disabled="!canSave(flag)"
        @click="save(flag.key)"
      >
        {{ flagsText("save") }}
      </button>
      <p
        v-if="
          statusKey === flag.key && (status === 'saving' || status === 'saved')
        "
        role="status"
      >
        {{ flagsText(status) }}
      </p>
    </div>
    <button
      type="button"
      class="btn-secondary"
      :disabled="busy"
      @click="refresh"
    >
      {{ flagsText("refresh") }}
    </button>
    <p v-if="status === 'loading' || status === 'error'" role="status">
      {{ flagsText(status) }}
    </p>
  </section>
</template>

<style scoped>
.experience-flags {
  display: grid;
  gap: 0.75rem;
  padding: 1rem;
}
.experience-flags__row {
  min-width: 0;
  padding-block: 0.75rem;
  border-top: 1px solid var(--border);
}
.experience-flags__row h3 {
  margin-block: 0 0.5rem;
  overflow-wrap: anywhere;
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

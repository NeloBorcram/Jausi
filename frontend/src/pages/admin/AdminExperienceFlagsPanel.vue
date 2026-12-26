<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import {
  canManageExperienceFlags,
  canManageExperienceTargets,
  parseExperienceFlags,
  parseBetaRoster,
  parseTargetIds,
  sameTargetIds,
  targetedAudiences,
  type BetaRoster,
  type ExperienceFlag,
  type ExperienceFlagKey,
  type ExperienceAudience,
} from "../../account/experienceFlags";
import AdminExperienceTargetPicker from "./AdminExperienceTargetPicker.vue";
import en from "../../i18n/experience-flags/en.json";
import de from "../../i18n/experience-flags/de.json";

const { t: flagsText, locale } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const id = useId();
const emit = defineEmits<{ changed: [] }>();
const { permissions, allowed } = useAdminAccess();
// The heading is an affordance for verified administrators, not a permission.
const canView = computed(
  () =>
    allowed.value &&
    !writesBlocked.value &&
    canManageExperienceFlags(permissions.value),
);
const canManage = computed(
  () =>
    canView.value &&
    (permissions.value as { adminExperienceFlags?: unknown } | null)
      ?.adminExperienceFlags === true,
);
const canTarget = computed(
  () => canManage.value && canManageExperienceTargets(permissions.value),
);
const rows = ref<ExperienceFlag[]>([]);
const beta = ref<BetaRoster | null>(null);
const betaDraft = ref<number[]>([]);
const targetDrafts = ref<Partial<Record<ExperienceFlagKey, number[]>>>({});
const choices = ref<Partial<Record<ExperienceFlagKey, ExperienceAudience>>>({});
const statusKey = ref<ExperienceFlagKey | "beta" | null>(null);
const status = ref<"idle" | "loading" | "saving" | "saved" | "error">("idle");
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

function optionsFor(flag: ExperienceFlag): ExperienceAudience[] {
  return canTarget.value
    ? [...options, ...targetedAudiences]
    : targetedAudiences.includes(flag.audience)
      ? [...options, flag.audience]
      : options;
}

function canSave(flag: ExperienceFlag): boolean {
  const desired = choices.value[flag.key];
  if (
    !canManage.value ||
    busy.value ||
    desired === undefined ||
    flag.revision >= Number.MAX_SAFE_INTEGER ||
    !optionsFor(flag).includes(desired)
  )
    return false;
  if (targetedAudiences.includes(desired) && !canTarget.value) return false;
  if (desired === "BETA" && beta.value === null) return false;
  if (desired === "SELECTED") {
    const targets = parseTargetIds(targetDrafts.value[flag.key] ?? []);
    return (
      targets !== null &&
      (desired !== flag.audience ||
        (flag.targetIds !== undefined &&
          !sameTargetIds(targets, flag.targetIds)))
    );
  }
  return desired !== flag.audience;
}

const canSaveBeta = computed(() => {
  const draft = parseTargetIds(betaDraft.value);
  return (
    canTarget.value &&
    !busy.value &&
    beta.value !== null &&
    beta.value.revision < Number.MAX_SAFE_INTEGER &&
    draft !== null &&
    !sameTargetIds(draft, beta.value.targetIds)
  );
});

function discardData() {
  rows.value = [];
  choices.value = {};
  targetDrafts.value = {};
  beta.value = null;
  betaDraft.value = [];
  statusKey.value = null;
}

function clear() {
  generation++;
  discardData();
  status.value = "idle";
}

function unconfirmed() {
  discardData();
  status.value = "error";
}

async function refresh() {
  if (!canManage.value || busy.value) return;
  const run = ++generation;
  status.value = "loading";
  discardData();
  try {
    const response = await request("get", "/admin/experience-flags");
    if (run !== generation || !canManage.value) return;
    const data = response.ok ? parseExperienceFlags(response.data) : null;
    if (
      data === null ||
      (canTarget.value &&
        data.some(
          (row) => row.audience === "SELECTED" && row.targetIds === undefined,
        )) ||
      (!canTarget.value && data.some((row) => row.targetIds !== undefined))
    ) {
      unconfirmed();
      return;
    }
    rows.value = data;
    choices.value = Object.fromEntries(
      data.map((row) => [row.key, row.audience]),
    );
    targetDrafts.value = Object.fromEntries(
      data.map((row) => [row.key, [...(row.targetIds ?? [])]]),
    );
    if (canTarget.value && data.length) {
      const result = await request("get", "/admin/experience-beta");
      if (run !== generation || !canTarget.value) return;
      const verified = result.ok ? parseBetaRoster(result.data) : null;
      if (!verified) {
        status.value = "error";
        return;
      }
      beta.value = verified;
      betaDraft.value = [...verified.targetIds];
    }
    status.value = "idle";
  } catch {
    if (run === generation && canManage.value) unconfirmed();
  }
}

async function save(key: ExperienceFlagKey) {
  const prior = rows.value.find((row) => row.key === key);
  const desired = choices.value[key];
  if (!prior || desired === undefined || !canSave(prior)) return;
  const targets =
    desired === "SELECTED"
      ? parseTargetIds(targetDrafts.value[key] ?? [])
      : null;
  if (desired === "SELECTED" && targets === null) return;
  const run = ++generation;
  statusKey.value = key;
  status.value = "saving";
  try {
    const response = await request("patch", "/admin/experience-flags/{key}", {
      params: { key: prior.key },
      body: {
        audience: desired,
        revision: prior.revision,
        ...(targets === null ? {} : { targetIds: targets }),
      },
    });
    if (run !== generation || !canManage.value) return;
    const data = response.ok ? parseExperienceFlags([response.data]) : null;
    const confirmed = data?.[0];
    if (
      !confirmed ||
      confirmed.key !== key ||
      confirmed.audience !== desired ||
      confirmed.revision !== prior.revision + 1 ||
      (targets !== null &&
        (confirmed.targetIds === undefined ||
          !sameTargetIds(targets, confirmed.targetIds)))
    ) {
      unconfirmed();
      return;
    }
    rows.value = rows.value.map((row) => (row.key === key ? confirmed : row));
    choices.value[key] = confirmed.audience;
    targetDrafts.value[key] = [...(confirmed.targetIds ?? [])];
    status.value = "saved";
    emit("changed");
  } catch {
    if (run === generation && canManage.value) unconfirmed();
  }
}

async function saveBeta() {
  const prior = beta.value;
  const targets = parseTargetIds(betaDraft.value);
  if (!prior || targets === null || !canSaveBeta.value) return;
  const run = ++generation;
  statusKey.value = "beta";
  status.value = "saving";
  try {
    const response = await request("patch", "/admin/experience-beta", {
      body: { revision: prior.revision, targetIds: targets },
    });
    if (run !== generation || !canTarget.value) return;
    const confirmed = response.ok ? parseBetaRoster(response.data) : null;
    if (
      !confirmed ||
      confirmed.revision !== prior.revision + 1 ||
      !sameTargetIds(confirmed.targetIds, targets)
    ) {
      unconfirmed();
      return;
    }
    beta.value = confirmed;
    betaDraft.value = [...confirmed.targetIds];
    status.value = "saved";
    emit("changed");
  } catch {
    if (run === generation && canTarget.value) unconfirmed();
  }
}

watch(
  [canManage, canTarget, permissions, sessionRevision],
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
    v-if="canView"
    :aria-labelledby="id"
    class="experience-flags surface"
  >
    <h2 :id="id">{{ flagsText("title") }}</h2>
    <p v-if="!canManage || (status === 'idle' && !rows.length)" role="status">
      {{ flagsText("unavailable") }}
    </p>
    <p v-else>{{ flagsText("description") }}</p>
    <p v-if="canManage && rows.length && !canTarget">
      {{ flagsText("targetingUnavailable") }}
    </p>
    <div v-if="canTarget && beta" class="experience-flags__row">
      <h3>{{ flagsText("betaTitle") }}</h3>
      <p>{{ flagsText("betaHint") }}</p>
      <AdminExperienceTargetPicker v-model="betaDraft" :disabled="busy" />
      <button
        type="button"
        class="btn-primary"
        :disabled="!canSaveBeta"
        @click="saveBeta"
      >
        {{ flagsText("saveBeta") }}
      </button>
      <p
        v-if="
          statusKey === 'beta' && (status === 'saving' || status === 'saved')
        "
        role="status"
      >
        {{ flagsText(status) }}
      </p>
    </div>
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
        <option
          v-for="option in optionsFor(flag)"
          :key="option"
          :value="option"
          :disabled="!canTarget && targetedAudiences.includes(option)"
        >
          {{ flagsText(option) }}
        </option>
      </select>
      <template v-if="canTarget && choices[flag.key] === 'SELECTED'">
        <p>{{ flagsText("selectedHint") }}</p>
        <AdminExperienceTargetPicker
          :model-value="targetDrafts[flag.key] ?? []"
          :disabled="busy"
          @update:model-value="targetDrafts[flag.key] = $event"
        />
      </template>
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
      v-if="canManage"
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

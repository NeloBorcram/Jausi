<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request, type ResponseData } from "../../api/client";
import { sessionRevision } from "../../account/useSession";
import { useAdminAccess } from "../../account/useAdminAccess";
import { writesBlocked } from "../../offline/offlineStatus";
import {
  builtInTheme,
  parseThemePolicy,
  setThemePolicy,
  themes,
  type Theme,
  type ThemePolicy,
} from "../../theme/preferences";
import de from "../../i18n/theme/de.json";
import en from "../../i18n/theme/en.json";

const { t: themeText, locale } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const uid = useId();
const { permissions, allowed } = useAdminAccess();
const canView = computed(() => {
  const grant = permissions.value as { roles?: string[] } | null;
  return (
    allowed.value &&
    Array.isArray(grant?.roles) &&
    grant.roles.includes("USER") &&
    (grant.roles.includes("ADMIN") || grant.roles.includes("OWNER"))
  );
});
type AdminView = ResponseData<"/admin/theme-policy", "get">;
const current = ref<ThemePolicy | null>(null);
const recent = ref<AdminView["recentChanges"]>([]);
const draftTheme = ref<Theme | null>(null);
const draftMode = ref<ThemePolicy["mode"]>("DEFAULT");
const status = ref<
  "idle" | "loading" | "saving" | "saved" | "failed" | "conflict"
>("idle");
let generation = 0;
const busy = computed(
  () => status.value === "loading" || status.value === "saving",
);
const previewTheme = computed(() => draftTheme.value ?? builtInTheme());
const canSave = computed(
  () =>
    canView.value &&
    !writesBlocked.value &&
    !busy.value &&
    status.value !== "conflict" &&
    current.value !== null &&
    (draftMode.value === "DEFAULT" || draftTheme.value !== null) &&
    (draftTheme.value !== current.value.theme ||
      draftMode.value !== current.value.mode),
);

function install(data: AdminView): boolean {
  const policy = parseThemePolicy(data?.policy);
  if (
    !policy ||
    !Array.isArray(data.recentChanges) ||
    data.recentChanges.length > 10
  )
    return false;
  current.value = policy;
  recent.value = data.recentChanges.filter(
    (entry) =>
      parseThemePolicy(entry?.policy) !== null &&
      Number.isSafeInteger(entry.actorAccountId) &&
      entry.actorAccountId > 0 &&
      typeof entry.changedAt === "string" &&
      Number.isFinite(Date.parse(entry.changedAt)),
  );
  draftTheme.value = policy.theme;
  draftMode.value = policy.mode;
  setThemePolicy(policy);
  return true;
}

async function load(): Promise<void> {
  const run = ++generation;
  current.value = null;
  recent.value = [];
  if (!canView.value || writesBlocked.value) {
    status.value = "idle";
    return;
  }
  status.value = "loading";
  const result = await request("get", "/admin/theme-policy");
  if (run !== generation || !canView.value) return;
  status.value = result.ok && install(result.data) ? "idle" : "failed";
}

async function save(): Promise<void> {
  if (!canSave.value || current.value === null) return;
  const run = ++generation;
  status.value = "saving";
  const result = await request("put", "/admin/theme-policy", {
    body: {
      theme: draftTheme.value,
      mode: draftMode.value,
      revision: current.value.revision,
    },
  });
  if (run !== generation || !canView.value) return;
  status.value =
    result.ok && install(result.data)
      ? "saved"
      : !result.ok && result.kind === "error" && result.status === 409
        ? "conflict"
        : "failed";
}
watch(draftMode, (mode) => {
  if (mode === "ENFORCED" && draftTheme.value === null)
    draftTheme.value = builtInTheme();
});
onMounted(load);
watch([sessionRevision, canView, writesBlocked], () => void load());
onUnmounted(() => generation++);
</script>

<template>
  <section
    v-if="canView"
    class="surface theme-admin"
    :aria-labelledby="uid + '-heading'"
  >
    <h2 :id="uid + '-heading'">{{ themeText("adminTitle") }}</h2>
    <p>{{ themeText("adminDescription") }}</p>
    <p v-if="writesBlocked" role="status">{{ themeText("offline") }}</p>
    <p v-else-if="status === 'loading'" role="status">
      {{ themeText("loading") }}
    </p>
    <p v-else-if="status === 'saved'" role="status">{{ themeText("saved") }}</p>
    <p v-else-if="status === 'failed' || status === 'conflict'" role="alert">
      {{ themeText(status) }}
    </p>
    <template v-if="current !== null">
      <label :for="uid + '-theme'">{{ themeText("label") }}</label>
      <select
        :id="uid + '-theme'"
        v-model="draftTheme"
        :disabled="busy || writesBlocked"
      >
        <option :value="null" :disabled="draftMode === 'ENFORCED'">
          {{ themeText("builtIn") }}
        </option>
        <option v-for="theme in themes" :key="theme" :value="theme">
          {{ themeText(theme) }}
        </option>
      </select>
      <label :for="uid + '-mode'">{{ themeText("adminMode") }}</label>
      <select
        :id="uid + '-mode'"
        v-model="draftMode"
        :disabled="busy || writesBlocked"
      >
        <option value="DEFAULT">{{ themeText("modeDefault") }}</option>
        <option value="ENFORCED">{{ themeText("modeEnforced") }}</option>
      </select>
      <div
        class="theme-admin__preview"
        :data-preview="previewTheme"
        :aria-label="themeText('adminPreview')"
      >
        <strong>{{ themeText(previewTheme) }}</strong>
        <div class="theme-admin__preview-card">
          {{ themeText("previewContent") }}
          <span>{{ themeText("previewAction") }}</span>
        </div>
      </div>
      <button
        class="btn-primary"
        type="button"
        :disabled="!canSave"
        @click="save"
      >
        {{ themeText("save") }}
      </button>
      <details v-if="recent.length">
        <summary>{{ themeText("history") }}</summary>
        <ul class="theme-admin__history">
          <li v-for="change in recent" :key="change.policy.revision">
            <time :datetime="change.changedAt">{{
              new Date(change.changedAt).toLocaleString(
                locale === "en" ? "en-GB" : "de-DE",
              )
            }}</time>
            <span>{{
              themeText("historyItem", {
                theme: themeText(change.policy.theme ?? "builtIn"),
                mode: themeText(
                  change.policy.mode === "ENFORCED"
                    ? "modeEnforced"
                    : "modeDefault",
                ),
                actor: change.actorAccountId,
              })
            }}</span>
          </li>
        </ul>
      </details>
    </template>
    <button
      class="btn-secondary"
      type="button"
      :disabled="busy || writesBlocked"
      @click="load"
    >
      {{ themeText("reload") }}
    </button>
  </section>
</template>

<style scoped>
.theme-admin {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  min-width: 0;
}
.theme-admin h2,
.theme-admin p {
  margin: 0;
}
.theme-admin select {
  max-width: 100%;
  min-width: 0;
  font-size: max(1rem, 16px);
}
.theme-admin__preview {
  --preview-background: #f5f0f7;
  --preview-surface: #fff;
  --preview-text: #31213c;
  --preview-primary: #613881;
  --preview-button: white;
  padding: 1rem;
  border: 1px solid var(--border-strong);
  border-radius: 0.75rem;
  color: var(--preview-text);
  background: var(--preview-background);
}
.theme-admin__preview[data-preview="elegant"] {
  --preview-background: #f2f1e9;
  --preview-surface: #fdfcf8;
  --preview-text: #222c26;
  --preview-primary: #294d3f;
}
.theme-admin__preview[data-preview="light"],
.theme-admin__preview[data-preview="system"] {
  --preview-background: #f5f7fa;
  --preview-surface: #fff;
  --preview-text: #172436;
  --preview-primary: #245397;
}
.theme-admin__preview[data-preview="dark"] {
  --preview-background: #111720;
  --preview-surface: #1d2734;
  --preview-text: #f2f4f8;
  --preview-primary: #385789;
}
@media (prefers-color-scheme: dark) {
  .theme-admin__preview[data-preview="system"] {
    --preview-background: #111720;
    --preview-surface: #1d2734;
    --preview-text: #f2f4f8;
    --preview-primary: #385789;
  }
}
.theme-admin__preview[data-preview="contrast"] {
  --preview-background: #fff;
  --preview-surface: #fff;
  --preview-text: #000;
  --preview-primary: #1021a3;
}
.theme-admin__preview-card {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem;
  margin-top: 0.5rem;
  background: var(--preview-surface);
  border-radius: 0.5rem;
  border: 1px solid currentColor;
}
.theme-admin__preview-card span {
  padding: 0.4rem 0.6rem;
  background: var(--preview-primary);
  color: var(--preview-button);
  border-radius: 0.5rem;
}
.theme-admin__history {
  list-style: none;
  padding: 0;
}
.theme-admin__history li {
  display: grid;
  gap: 0.15rem;
  padding: 0.4rem 0;
  border-bottom: 1px solid var(--border);
  overflow-wrap: anywhere;
}
</style>

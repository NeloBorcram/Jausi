<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import type { components } from "../../api/schema";
import { sessionRevision } from "../../account/useSession";
import { formatDateTime, type Locale } from "../../i18n";
import { writesBlocked } from "../../offline/offlineStatus";

type Scope = components["schemas"]["PersonalAccessTokenScope"];
type Token = components["schemas"]["PersonalAccessTokenSummary"];
const { t: patText, locale } = useI18n({
  useScope: "local",
  messages: {
    en: {
      title: "Personal API access tokens",
      intro:
        "Create a token for your own account. Select the permitted API operations and validity.",
      name: "Token name",
      duration: "Validity in hours (1–720)",
      scopes: "Permissions",
      all: "Select all permissions",
      issue: "Create token",
      revoke: "Revoke",
      secret: "Copy this token now. It cannot be shown again.",
      copy: "Copy token",
      copied: "Copied",
      dismiss: "Hide token",
      expiry: "Expires: {date}",
      failed: "Request failed. Please refresh and try again.",
      refresh: "Refresh",
      empty: "No active tokens.",
      help: "In staging Swagger, authorize using X-Jausi-PAT. Keep your staging Basic authentication.",
    },
    de: {
      title: "Persönliche API-Zugriffstokens",
      intro:
        "Erstelle ein Token für dein eigenes Konto. Wähle die erlaubten API-Zugriffe und die Gültigkeitsdauer.",
      name: "Tokenname",
      duration: "Gültigkeit in Stunden (1–720)",
      scopes: "Berechtigungen",
      all: "Alle Berechtigungen auswählen",
      issue: "Token erstellen",
      revoke: "Widerrufen",
      secret: "Kopiere das Token jetzt. Es kann nicht erneut angezeigt werden.",
      copy: "Token kopieren",
      copied: "Kopiert",
      dismiss: "Token ausblenden",
      expiry: "Gültig bis: {date}",
      failed:
        "Anfrage fehlgeschlagen. Bitte aktualisieren und erneut versuchen.",
      refresh: "Aktualisieren",
      empty: "Keine aktiven Tokens.",
      help: "In Staging-Swagger mit X-Jausi-PAT autorisieren. Die Staging-Basisauthentifizierung bleibt bestehen.",
    },
  },
});
const scopes = ref<Scope[]>([]);
const rows = ref<Token[]>([]);
const selected = ref<Scope[]>([]);
const name = ref("");
const duration = ref(24);
const secret = ref("");
const copied = ref(false);
const busy = ref(false);
const available = ref(false);
const error = ref(false);
let generation = 0;
const all = computed(
  () =>
    scopes.value.length > 0 && selected.value.length === scopes.value.length,
);
const canIssue = computed(
  () =>
    !busy.value &&
    !writesBlocked.value &&
    name.value.trim().length > 0 &&
    selected.value.length > 0 &&
    Number.isInteger(duration.value) &&
    duration.value >= 1 &&
    duration.value <= 720,
);
function clearSecret() {
  secret.value = "";
  copied.value = false;
}
async function load() {
  const turn = ++generation;
  busy.value = true;
  error.value = false;
  const result = await request("get", "/admin/personal-access-tokens");
  if (turn !== generation) return;
  busy.value = false;
  if (result.ok) {
    available.value = true;
    scopes.value = result.data.scopes;
    rows.value = result.data.tokens;
    selected.value = selected.value.filter((scope) =>
      scopes.value.includes(scope),
    );
  } else {
    available.value = !(
      result.kind === "error" && [403, 404].includes(result.status)
    );
    error.value = available.value;
  }
}
async function issue() {
  if (!canIssue.value) return;
  const turn = ++generation;
  busy.value = true;
  error.value = false;
  clearSecret();
  const result = await request("post", "/admin/personal-access-tokens", {
    body: {
      name: name.value.trim(),
      scopes: selected.value,
      validityHours: duration.value,
    },
  });
  if (turn !== generation) return;
  busy.value = false;
  if (!result.ok) {
    error.value = true;
    return;
  }
  const { token, ...summary } = result.data;
  secret.value = token;
  rows.value = [summary, ...rows.value];
  name.value = "";
  selected.value = [];
}
async function revoke(id: string) {
  if (busy.value || writesBlocked.value) return;
  const turn = ++generation;
  busy.value = true;
  clearSecret();
  const result = await request("delete", "/admin/personal-access-tokens/{id}", {
    params: { id },
  });
  if (turn !== generation) return;
  busy.value = false;
  if (result.ok) rows.value = rows.value.filter((row) => row.id !== id);
  else error.value = true;
}
async function copy() {
  try {
    await navigator.clipboard.writeText(secret.value);
    copied.value = true;
  } catch {
    copied.value = false;
  }
}
watch(
  sessionRevision,
  () => {
    clearSecret();
    available.value = false;
    rows.value = [];
    scopes.value = [];
    selected.value = [];
    name.value = "";
    duration.value = 24;
    void load();
  },
  { immediate: true },
);
onUnmounted(() => {
  generation++;
  clearSecret();
});
</script>

<template>
  <section
    v-if="available"
    class="admin-card pat-panel"
    aria-labelledby="personal-api-title"
  >
    <h2 id="personal-api-title">{{ patText("title") }}</h2>
    <p>{{ patText("intro") }}</p>
    <p>{{ patText("help") }}</p>
    <form class="pat-form" @submit.prevent="issue">
      <label
        >{{ patText("name") }} <input v-model="name" maxlength="80" required
      /></label>
      <label
        >{{ patText("duration") }}
        <input
          v-model.number="duration"
          type="number"
          min="1"
          max="720"
          required
      /></label>
      <fieldset :disabled="busy || writesBlocked">
        <legend>{{ patText("scopes") }}</legend>
        <label
          ><input
            type="checkbox"
            :checked="all"
            @change="selected = all ? [] : [...scopes]"
          />
          {{ patText("all") }}</label
        >
        <label v-for="scope in scopes" :key="scope"
          ><input v-model="selected" type="checkbox" :value="scope" />
          <code>{{ scope }}</code></label
        >
      </fieldset>
      <button type="submit" :disabled="!canIssue">
        {{ patText("issue") }}
      </button>
    </form>
    <div v-if="secret" class="pat-secret" role="status">
      <strong>{{ patText("secret") }}</strong>
      <input
        :value="secret"
        readonly
        :aria-label="patText('secret')"
        @focus="($event.target as HTMLInputElement).select()"
      />
      <button type="button" @click="copy">
        {{ patText(copied ? "copied" : "copy") }}
      </button>
      <button type="button" @click="clearSecret">
        {{ patText("dismiss") }}
      </button>
    </div>
    <p v-if="error" role="alert">{{ patText("failed") }}</p>
    <button type="button" :disabled="busy" @click="load">
      {{ patText("refresh") }}
    </button>
    <p v-if="rows.length === 0">{{ patText("empty") }}</p>
    <ul class="pat-list">
      <li v-for="row in rows" :key="row.id">
        <strong>{{ row.name }}</strong>
        <span>{{
          patText("expiry", {
            date: formatDateTime(new Date(row.expiresAt), locale as Locale),
          })
        }}</span>
        <span>{{ row.scopes.join(", ") }}</span>
        <button
          type="button"
          :disabled="busy || writesBlocked"
          @click="revoke(row.id)"
        >
          {{ patText("revoke") }}
        </button>
      </li>
    </ul>
  </section>
</template>
<style scoped>
.pat-panel,
.pat-form,
.pat-secret,
.pat-list li,
.pat-form fieldset {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}
.pat-form label {
  display: grid;
  gap: 0.25rem;
}
.pat-form fieldset label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.pat-panel input:not([type="checkbox"]) {
  width: 100%;
  min-width: 0;
}
.pat-list {
  padding: 0;
  list-style: none;
}
.pat-list li {
  padding-block: 0.75rem;
  overflow-wrap: anywhere;
}
</style>

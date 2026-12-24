<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision, useSession } from "../../account/useSession";
import { request, type ResponseData } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import type { components } from "../../api/schema";

type Preferences = ResponseData<"/account/preferences", "get">;
type Input = components["schemas"]["AccountPreferenceInput"];
type Diet = Input["diet"];

const { t } = useI18n();
const session = useSession();
const allowed = computed(
  () =>
    session.state.value === "signedIn" &&
    !!session.email.value &&
    !writesBlocked.value,
);
const stored = ref<Preferences | null>(null);
const open = ref(false);
const busy = ref(false);
const message = ref<"saved" | "failed" | "">("");
const diet = ref<Diet>(null);
const minutes = ref("");
const servings = ref("");
let generation = 0;

function resetFields(): void {
  diet.value = stored.value?.diet ?? null;
  minutes.value = String(stored.value?.preferredCookingMinutes ?? "");
  servings.value = String(stored.value?.preferredServings ?? "");
}

function invalidate(): void {
  generation++;
  stored.value = null;
  open.value = false;
  busy.value = false;
  message.value = "";
  resetFields();
}

async function currentSession(address: string | null): Promise<boolean> {
  const result = await request("get", "/session");
  return result.ok && result.data.email === address;
}

function validNumber(value: unknown, maximum: number): boolean {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= maximum)
  );
}

function valid(value: Preferences): boolean {
  return (
    typeof value?.enabled === "boolean" &&
    [null, "FLEXIBLE", "VEGETARIAN", "VEGAN"].includes(value.diet) &&
    validNumber(value.preferredCookingMinutes, 240) &&
    validNumber(value.preferredServings, 12)
  );
}

async function load(): Promise<void> {
  invalidate();
  if (!allowed.value) return;
  const run = generation;
  const address = session.email.value;
  const result = await request("get", "/account/preferences");
  if (run !== generation || !allowed.value || !result.ok) return;
  if (!valid(result.data) || !result.data.enabled) return;
  // Do not display data from a different session established in another tab.
  if (!(await currentSession(address)) || run !== generation || !allowed.value)
    return;
  stored.value = result.data;
  resetFields();
}

watch(
  [session.state, session.email, sessionRevision, writesBlocked],
  () => void load(),
  {
    flush: "sync",
    immediate: true,
  },
);
onUnmounted(invalidate);

function edit(): void {
  if (!allowed.value || !stored.value?.enabled) return;
  resetFields();
  message.value = "";
  open.value = true;
}

function cancel(): void {
  if (busy.value) return;
  resetFields();
  message.value = "";
  open.value = false;
}

function optionalNumber(text: string): number | null {
  return text === "" ? null : Number(text);
}

async function save(clear = false): Promise<void> {
  if (!allowed.value || !stored.value?.enabled || busy.value) return;
  const body: Input = clear
    ? { diet: null, preferredCookingMinutes: null, preferredServings: null }
    : {
        diet: diet.value,
        preferredCookingMinutes: optionalNumber(minutes.value),
        preferredServings: optionalNumber(servings.value),
      };
  if (
    !validNumber(body.preferredCookingMinutes, 240) ||
    !validNumber(body.preferredServings, 12)
  ) {
    message.value = "failed";
    return;
  }
  const run = generation;
  const address = session.email.value;
  busy.value = true;
  message.value = "";
  try {
    if (!(await currentSession(address))) {
      if (run === generation) invalidate();
      return;
    }
    if (run !== generation || !allowed.value) return;
    const result = await request("put", "/account/preferences", { body });
    if (run !== generation || !allowed.value) return;
    if (!result.ok || !valid(result.data) || !result.data.enabled) {
      message.value = "failed";
      return;
    }
    if (!(await currentSession(address))) {
      if (run === generation) invalidate();
      return;
    }
    if (run !== generation || !allowed.value) return;
    stored.value = result.data;
    resetFields();
    message.value = "saved";
    open.value = false;
  } finally {
    if (run === generation) busy.value = false;
  }
}
</script>

<template>
  <section
    v-if="stored?.enabled"
    class="profile-panel"
    aria-labelledby="profile-title"
  >
    <h2 id="profile-title">{{ t("profile.title") }}</h2>
    <div class="profile-card">
      <p>{{ t("profile.hint") }}</p>
      <p v-if="message === 'saved'" role="status">{{ t("profile.saved") }}</p>
      <button v-if="!open" type="button" @click="edit">
        {{ t("profile.edit") }}
      </button>
      <form v-else @submit.prevent="save()">
        <fieldset :disabled="busy || !allowed">
          <legend>{{ t("profile.optional") }}</legend>
          <label for="profile-diet">{{ t("profile.diet") }}</label>
          <select id="profile-diet" v-model="diet">
            <option :value="null">{{ t("profile.unset") }}</option>
            <option value="FLEXIBLE">{{ t("profile.flexible") }}</option>
            <option value="VEGETARIAN">{{ t("profile.vegetarian") }}</option>
            <option value="VEGAN">{{ t("profile.vegan") }}</option>
          </select>
          <label for="profile-minutes">{{ t("profile.minutes") }}</label>
          <input
            id="profile-minutes"
            v-model="minutes"
            type="number"
            min="1"
            max="240"
            step="1"
            inputmode="numeric"
          />
          <label for="profile-servings">{{ t("profile.servings") }}</label>
          <input
            id="profile-servings"
            v-model="servings"
            type="number"
            min="1"
            max="12"
            step="1"
            inputmode="numeric"
          />
          <p>{{ t("profile.allergyNotice") }}</p>
          <p v-if="message === 'failed'" role="alert">
            {{ t("profile.failed") }}
          </p>
          <button type="submit">{{ t("profile.save") }}</button>
          <button type="button" @click="save(true)">
            {{ t("profile.clear") }}
          </button>
          <button type="button" @click="cancel">
            {{ t("profile.cancel") }}
          </button>
        </fieldset>
      </form>
    </div>
  </section>
</template>

<style scoped>
.profile-panel {
  margin: 22px 0 var(--space-4);
  min-width: 0;
}
.profile-panel h2 {
  margin: 0 4px 8px;
  color: var(--violet-dark);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.profile-card {
  display: grid;
  gap: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: var(--space-3);
}
.profile-card p {
  margin: 0;
  overflow-wrap: anywhere;
}
.profile-card fieldset {
  display: grid;
  gap: var(--space-2);
  border: 0;
  min-width: 0;
  margin: 0;
  padding: 0;
}
.profile-card legend {
  margin-bottom: var(--space-2);
}
.profile-card select,
.profile-card input,
.profile-card button {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  min-height: 44px;
  margin: 0;
  white-space: normal;
}
</style>

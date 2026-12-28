<script setup lang="ts">
import { onMounted, onScopeDispose, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { useSession, sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import { useExperiencePathHints } from "../../account/experiencePaths";
import {
  isCopyMode,
  starterCopyScope,
  type StarterCopyMode,
} from "../../recipes/starterCopy";

const { t } = useI18n();
const session = useSession();
const { visible } = useExperiencePathHints();
const id = useId();
const mode = ref<StarterCopyMode | null>(null);
const selection = ref<StarterCopyMode>("ASK");
const busy = ref(false);
const failed = ref(false);
const saved = ref(false);
let generation = 0;
const modes: StarterCopyMode[] = ["ASK", "ALWAYS", "NEVER"];

async function load(): Promise<void> {
  const run = ++generation;
  mode.value = null;
  busy.value = false;
  failed.value = false;
  saved.value = false;
  if (!visible("starter-catalog") || writesBlocked.value) return;
  const scope = starterCopyScope();
  if (!scope.current()) return;
  const result = await request("get", "/account/starter-copy-preference");
  if (
    run !== generation ||
    !scope.current() ||
    !result.ok ||
    !isCopyMode(result.data?.mode)
  )
    return;
  if (!(await scope.verify()) || run !== generation) return;
  mode.value = selection.value = result.data.mode;
}

async function save(): Promise<void> {
  if (
    busy.value ||
    !mode.value ||
    !isCopyMode(selection.value) ||
    !visible("starter-catalog")
  )
    return;
  const run = generation;
  const scope = starterCopyScope();
  busy.value = true;
  failed.value = saved.value = false;
  try {
    if (!(await scope.verify()) || run !== generation) return;
    const result = await request("put", "/account/starter-copy-preference", {
      body: { mode: selection.value },
    });
    if (run !== generation || !scope.current()) return;
    if (!result.ok || !isCopyMode(result.data?.mode)) {
      failed.value = true;
      return;
    }
    if (!(await scope.verify()) || run !== generation) return;
    mode.value = selection.value = result.data.mode;
    saved.value = true;
  } finally {
    if (run === generation) busy.value = false;
  }
}

onMounted(() => void load());
watch(
  [
    sessionRevision,
    session.state,
    session.accountId,
    session.email,
    writesBlocked,
    () => visible("starter-catalog"),
  ],
  () => void load(),
  { flush: "sync" },
);
onScopeDispose(() => {
  generation++;
});
</script>

<template>
  <section
    v-if="mode !== null && visible('starter-catalog')"
    class="surface starter-copy-preference"
  >
    <h2>{{ t("recipes.starterCopy.preferenceTitle") }}</h2>
    <p>{{ t("recipes.starterCopy.preferenceText") }}</p>
    <form @submit.prevent="save">
      <label :for="id">{{ t("recipes.starterCopy.preferenceLabel") }}</label>
      <select :id="id" v-model="selection" :disabled="busy || writesBlocked">
        <option v-for="entry in modes" :key="entry" :value="entry">
          {{ t(`recipes.starterCopy.mode.${entry}`) }}
        </option>
      </select>
      <button
        type="submit"
        class="btn-primary"
        :disabled="busy || writesBlocked || mode === selection"
      >
        {{ t("recipes.starterCopy.savePreference") }}
      </button>
    </form>
    <p v-if="saved" role="status">
      {{ t("recipes.starterCopy.preferenceSaved") }}
    </p>
    <p v-if="failed" role="alert">
      {{ t("recipes.starterCopy.preferenceFailed") }}
    </p>
  </section>
</template>

<style scoped>
.starter-copy-preference {
  margin-block: var(--space-3);
}
.starter-copy-preference h2,
.starter-copy-preference p {
  margin: 0 0 var(--space-2);
}
.starter-copy-preference form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
}
.starter-copy-preference select {
  min-height: 44px;
  min-width: 0;
  width: 100%;
  font: inherit;
  color: inherit;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px;
}
.starter-copy-preference button {
  min-height: 44px;
  min-width: 0;
  max-width: 100%;
  justify-self: start;
  hyphens: auto;
  overflow-wrap: anywhere;
}
</style>

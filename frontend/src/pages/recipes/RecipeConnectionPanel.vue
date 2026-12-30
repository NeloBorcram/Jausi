<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { integrationRequest } from "../../api/client";
import type { components } from "../../api/schema";
import { alertText } from "../../i18n";
import { sessionRevision, useSession } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";

type Connection = components["schemas"]["RecipeOAuthConnection"];
const { t } = useI18n();
const { state } = useSession();
const connections = ref<Connection[]>([]);
const available = ref(false);
const busy = ref(false);
const error = ref("");
let generation = 0;
let mounted = false;

function clear() {
  generation++;
  connections.value = [];
  available.value = false;
  busy.value = false;
  error.value = "";
}
function current(run: number, revision: number) {
  return (
    mounted &&
    run === generation &&
    revision === sessionRevision.value &&
    state.value === "signedIn" &&
    !writesBlocked.value
  );
}
async function load() {
  if (!mounted || state.value !== "signedIn" || writesBlocked.value) return;
  const run = ++generation;
  const revision = sessionRevision.value;
  const result = await integrationRequest(
    "get",
    "/v1/recipe-oauth/connections",
  );
  if (!current(run, revision)) return;
  if (result.ok) {
    available.value = true;
    connections.value = result.data;
  } else if (
    result.kind === "error" &&
    (result.status === 403 || result.status === 404)
  )
    clear();
  else if (available.value)
    error.value = alertText(result) ?? t("recipeIntegration.failed");
}
async function disconnect(id: string) {
  if (
    busy.value ||
    writesBlocked.value ||
    !connections.value.some((c) => c.id === id)
  )
    return;
  const run = ++generation;
  const revision = sessionRevision.value;
  busy.value = true;
  error.value = "";
  try {
    const result = await integrationRequest(
      "delete",
      "/v1/recipe-oauth/connections/{id}",
      { params: { id } },
    );
    if (!current(run, revision)) return;
    if (result.ok)
      connections.value = connections.value.filter((c) => c.id !== id);
    else
      error.value =
        alertText(result, "delete") ?? t("recipeIntegration.failed");
  } finally {
    if (current(run, revision)) busy.value = false;
  }
}

watch(
  [state, sessionRevision, writesBlocked],
  () => {
    clear();
    void load();
  },
  { flush: "sync" },
);
onMounted(() => {
  mounted = true;
  void load();
});
onBeforeUnmount(() => {
  mounted = false;
  clear();
});
</script>

<template>
  <section v-if="available" class="surface integration-panel">
    <h2>{{ t("recipeIntegration.connections") }}</h2>
    <p>{{ t("recipeIntegration.connectionsHelp") }}</p>
    <p v-if="!connections.length">
      {{ t("recipeIntegration.connectionsEmpty") }}
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
    <ul class="integration-list">
      <li v-for="connection in connections" :key="connection.id">
        <strong>{{ connection.clientId }}</strong>
        <span>{{
          connection.scopes
            .map((s) => t(`recipeIntegration.scope.${s}`))
            .join(", ")
        }}</span>
        <span>{{
          t("recipeIntegration.connectionLastUsed", {
            date: new Date(connection.lastUsedAt).toLocaleString(),
          })
        }}</span>
        <span>{{
          t("recipeIntegration.connectionExpiration", {
            date: new Date(connection.expiresAt).toLocaleString(),
          })
        }}</span>
        <button
          class="btn-secondary"
          type="button"
          :disabled="busy || writesBlocked"
          @click="disconnect(connection.id)"
        >
          {{ t("recipeIntegration.disconnect") }}
        </button>
      </li>
    </ul>
  </section>
</template>

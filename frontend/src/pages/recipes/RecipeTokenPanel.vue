<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { integrationRequest } from "../../api/client";
import type { components } from "../../api/schema";
import { alertText } from "../../i18n";
import { sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import type { IntegrationScope } from "../../recipes/portableRecipe";

const props = defineProps<{ editorial: boolean }>();
const { t } = useI18n();
const scopes = ref<IntegrationScope[]>([]);
const available: IntegrationScope[] = [
  "ingredients:read",
  "recipes:read",
  "recipes:write",
  "catalog:drafts:write",
];
const availableScopes = computed(() =>
  available.filter(
    (scope) => scope !== "catalog:drafts:write" || props.editorial,
  ),
);
const grants = ref<components["schemas"]["RecipeIntegrationGrant"][]>([]);
const issued = ref("");
const busy = ref(false);
const error = ref("");
watch(
  sessionRevision,
  () => {
    issued.value = "";
    grants.value = [];
    scopes.value = [];
    error.value = "";
  },
  { flush: "sync" },
);
watch(
  () => props.editorial,
  (allowed) => {
    if (!allowed)
      scopes.value = scopes.value.filter((s) => s !== "catalog:drafts:write");
  },
);
async function load() {
  const before = sessionRevision.value;
  const result = await integrationRequest("get", "/v1/integration-tokens");
  if (before !== sessionRevision.value) return;
  if (result.ok) grants.value = result.data;
  else error.value = alertText(result) ?? t("recipeIntegration.failed");
}
onMounted(load);
async function issue() {
  const before = sessionRevision.value;
  busy.value = true;
  issued.value = "";
  error.value = "";
  try {
    const result = await integrationRequest("post", "/v1/integration-tokens", {
      body: { scopes: scopes.value },
    });
    if (before !== sessionRevision.value) return;
    if (result.ok) {
      issued.value = result.data.token;
      scopes.value = [];
      await load();
    } else
      error.value = alertText(result, "save") ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}
async function revoke(id: string) {
  const before = sessionRevision.value;
  busy.value = true;
  error.value = "";
  issued.value = "";
  try {
    const result = await integrationRequest(
      "delete",
      "/v1/integration-tokens/{id}",
      {
        params: { id },
      },
    );
    if (before !== sessionRevision.value) return;
    if (result.ok) await load();
    else
      error.value =
        alertText(result, "delete") ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="surface integration-panel">
    <h2>{{ t("recipeIntegration.external") }}</h2>
    <p>{{ t("recipeIntegration.tokenHelp") }}</p>
    <label
      v-for="scope in availableScopes"
      :key="scope"
      class="integration-check"
    >
      <input
        v-model="scopes"
        type="checkbox"
        :value="scope"
        :disabled="busy || writesBlocked"
      />
      {{ t(`recipeIntegration.scope.${scope}`) }}
    </label>
    <button
      class="btn-primary"
      type="button"
      :disabled="!scopes.length || busy || writesBlocked"
      @click="issue"
    >
      {{ t("recipeIntegration.issue") }}
    </button>
    <label v-if="issued" for="integration-secret">{{
      t("recipeIntegration.oneTime")
    }}</label>
    <textarea
      v-if="issued"
      id="integration-secret"
      readonly
      rows="2"
      :value="issued"
      spellcheck="false"
    />
    <p v-if="issued">
      {{ t("recipeIntegration.endpoint") }}{{ ": "
      }}<code>{{ "/api/v1/external/mcp" }}</code>
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
    <ul class="integration-list">
      <li v-for="grant in grants" :key="grant.id">
        <span>{{
          grant.scopes
            .map((scope) => t(`recipeIntegration.scope.${scope}`))
            .join(", ")
        }}</span>
        <span>{{ new Date(grant.expiresAt).toLocaleString() }}</span>
        <button
          class="btn-secondary"
          type="button"
          :disabled="busy || writesBlocked"
          @click="revoke(grant.id)"
        >
          {{ t("recipeIntegration.revoke") }}
        </button>
      </li>
    </ul>
  </section>
</template>

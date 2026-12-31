<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import type { components } from "../../api/schema";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/personal-access-tokens/de.json";
import en from "../../i18n/personal-access-tokens/en.json";

const { t: patText } = useI18n({ useScope: "local", messages: { de, en } });
type Role = components["schemas"]["PersonalAccessTokenRole"];
type Policy = components["schemas"]["PersonalAccessTokenRolePolicy"];
const roleOptions: Role[] = ["OWNER", "ADMIN", "MODERATOR", "USER"];
const { allowed } = useAdminAccess();
const policy = ref<Policy | null>(null);
const selection = ref<Role[]>([]);
const busy = ref(false);
const result = ref<"" | "saved" | "failed">("");
let generation = 0;
const changed = computed(
  () =>
    policy.value !== null &&
    (selection.value.length !== policy.value.roles.length ||
      selection.value.some((role) => !policy.value?.roles.includes(role))),
);
const canSave = computed(
  () => allowed.value && !writesBlocked.value && !busy.value && changed.value,
);

async function load() {
  const turn = ++generation;
  policy.value = null;
  busy.value = false;
  result.value = "";
  if (!allowed.value || writesBlocked.value) return;
  busy.value = true;
  const response = await request("get", "/admin/personal-access-token-policy");
  if (turn !== generation || !allowed.value) return;
  busy.value = false;
  if (response.ok) {
    policy.value = response.data;
    selection.value = [...response.data.roles];
  }
}

async function save() {
  if (!canSave.value || !policy.value) return;
  const turn = ++generation;
  busy.value = true;
  const response = await request("put", "/admin/personal-access-token-policy", {
    body: { roles: selection.value, revision: policy.value.revision },
  });
  if (turn !== generation || !allowed.value) return;
  busy.value = false;
  if (response.ok) {
    policy.value = response.data;
    selection.value = [...response.data.roles];
    result.value = "saved";
  } else result.value = "failed";
}
watch([allowed, writesBlocked, sessionRevision], () => void load(), {
  flush: "sync",
});
onMounted(load);
onUnmounted(() => generation++);
</script>

<template>
  <section
    v-if="policy"
    class="surface pat-policy"
    aria-labelledby="pat-policy-heading"
  >
    <h2 id="pat-policy-heading">{{ patText("policyTitle") }}</h2>
    <p>{{ patText("policyHelp") }}</p>
    <form @submit.prevent="save">
      <fieldset :disabled="busy || writesBlocked">
        <legend>{{ patText("scopes") }}</legend>
        <label v-for="role in roleOptions" :key="role">
          <input v-model="selection" type="checkbox" :value="role" />
          {{ patText("roles." + role) }}
        </label>
      </fieldset>
      <button class="btn-primary" type="submit" :disabled="!canSave">
        {{ patText("save") }}
      </button>
      <button type="button" :disabled="busy" @click="load">
        {{ patText("refresh") }}
      </button>
      <p v-if="result" role="status">{{ patText(result) }}</p>
    </form>
  </section>
</template>
<style scoped>
.pat-policy,
.pat-policy form,
.pat-policy fieldset {
  display: grid;
  gap: 0.75rem;
  min-width: 0;
}
.pat-policy label {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
</style>

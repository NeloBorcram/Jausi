<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch, computed } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { sessionRevision } from "../../account/useSession";
import { useAdminAccess } from "../../account/useAdminAccess";
import { writesBlocked } from "../../offline/offlineStatus";
import type { components } from "../../api/schema";
const { t } = useI18n();
const { allowed } = useAdminAccess();
type Policy = components["schemas"]["CookingLayout"];
const policy = ref<Policy | null>(null);
const selection = ref<Policy["layout"]>("ACCORDION");
const status = ref<"" | "saved" | "failed">("");
const labels = computed(() => ({
  ACCORDION: t("adaptiveCooking.layouts.ACCORDION"),
  TABS: t("adaptiveCooking.layouts.TABS"),
  GUIDED: t("adaptiveCooking.layouts.GUIDED"),
}));
const descriptions = computed(() => ({
  ACCORDION: t("adaptiveCooking.layoutDescriptions.ACCORDION"),
  TABS: t("adaptiveCooking.layoutDescriptions.TABS"),
  GUIDED: t("adaptiveCooking.layoutDescriptions.GUIDED"),
}));
const busy = ref(false);
let generation = 0;
const canSave = computed(
  () =>
    allowed.value &&
    !writesBlocked.value &&
    !busy.value &&
    policy.value !== null &&
    policy.value.layout !== selection.value,
);
async function load() {
  const run = ++generation;
  policy.value = null;
  busy.value = false;
  status.value = "";
  if (!allowed.value || writesBlocked.value) return;
  const response = await request("get", "/admin/cooking-layout");
  if (run !== generation || !allowed.value) return;
  if (response.ok) {
    policy.value = response.data;
    selection.value = response.data.layout;
  }
}
async function save() {
  if (!canSave.value || !policy.value) return;
  const run = ++generation;
  busy.value = true;
  const response = await request("put", "/admin/cooking-layout", {
    body: { layout: selection.value, revision: policy.value.revision },
  });
  if (run !== generation || !allowed.value) return;
  busy.value = false;
  if (response.ok) {
    policy.value = response.data;
    selection.value = response.data.layout;
    status.value = "saved";
  } else status.value = "failed";
}
watch([allowed, writesBlocked, sessionRevision], () => void load(), {
  flush: "sync",
});
onMounted(load);
onUnmounted(() => generation++);
</script>
<template>
  <section v-if="policy" class="surface admin-cooking-layout">
    <h2>{{ t("adaptiveCooking.adminTitle") }}</h2>
    <p>{{ t("adaptiveCooking.adminHelp") }}</p>
    <label for="cooking-layout">{{ t("adaptiveCooking.layout") }}</label>
    <select
      id="cooking-layout"
      v-model="selection"
      data-testid="cooking-layout"
      :disabled="busy || writesBlocked"
    >
      <option
        v-for="value in ['ACCORDION', 'TABS', 'GUIDED'] as const"
        :key="value"
        :value="value"
      >
        {{ labels[value] }}
      </option>
    </select>
    <p>{{ descriptions[selection] }}</p>
    <button
      class="btn-primary"
      type="button"
      :disabled="!canSave"
      @click="save"
    >
      {{ t("adaptiveCooking.save") }}
    </button>
    <button class="btn-secondary" type="button" :disabled="busy" @click="load">
      {{ t("adaptiveCooking.reload") }}
    </button>
    <p v-if="status" :role="status === 'failed' ? 'alert' : 'status'">
      {{
        status === "saved"
          ? t("adaptiveCooking.saved")
          : t("adaptiveCooking.failed")
      }}
    </p>
  </section>
</template>
<style scoped>
.admin-cooking-layout {
  padding: var(--space-3);
  display: grid;
  gap: var(--space-2);
}
</style>

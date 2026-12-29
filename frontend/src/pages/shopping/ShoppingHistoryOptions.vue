<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { captureSessionScope } from "../../account/sessionScope";
import { sessionRevision } from "../../account/useSession";

defineProps<{ disabled: boolean }>();
const { t } = useI18n();
const clearing = ref(false);
const confirmClear = ref(false);
const historyMessage = ref("");
watch(
  sessionRevision,
  () => {
    clearing.value = false;
    confirmClear.value = false;
    historyMessage.value = "";
  },
  { flush: "sync" },
);
async function clearHistory() {
  const owns = captureSessionScope();
  clearing.value = true;
  historyMessage.value = "";
  const result = await request("delete", "/shopping-history").catch(() => null);
  if (!owns()) return;
  clearing.value = false;
  confirmClear.value = false;
  historyMessage.value = t(
    result?.ok ? "shopping.historyCleared" : "shopping.historyClearFailed",
  );
}
</script>
<template>
  <details>
    <summary>{{ t("shopping.clearHistory") }}</summary>
    <p v-if="confirmClear">{{ t("shopping.clearHistoryConfirm") }}</p>
    <button
      v-if="!confirmClear"
      type="button"
      class="btn-secondary"
      :disabled="disabled || clearing"
      @click="confirmClear = true"
    >
      {{ t("shopping.clearHistory") }}
    </button>
    <template v-else>
      <button
        type="button"
        class="btn-secondary"
        :disabled="disabled || clearing"
        @click="clearHistory"
      >
        {{ t("shopping.clearHistory") }}
      </button>
      <button
        type="button"
        class="btn-secondary"
        :disabled="clearing"
        @click="confirmClear = false"
      >
        {{ t("shopping.cancel") }}
      </button>
    </template>
    <p v-if="historyMessage" role="status">{{ historyMessage }}</p>
  </details>
</template>
<style scoped>
summary {
  cursor: pointer;
  min-height: 44px;
  align-content: center;
  font-weight: 600;
}
button {
  min-height: 44px;
}
</style>

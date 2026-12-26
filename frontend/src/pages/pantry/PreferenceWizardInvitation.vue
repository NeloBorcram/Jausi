<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  createPreferenceWizard,
  dismissedWizardRevision,
} from "../../account/preferenceWizard";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import AccountPreferencesPanel from "../account/AccountPreferencesPanel.vue";

const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const session = useSession();
const completed = ref(false);
const { visible, refresh, dismiss } = createPreferenceWizard(
  session,
  async () => {
    const result = await request("get", "/auth/features");
    return result.ok ? result.data : null;
  },
  async () => {
    const result = await request("get", "/session");
    return result.ok ? result.data : null;
  },
  sessionRevision,
  writesBlocked,
  dismissedWizardRevision,
);

onMounted(() => void refresh());
watch(
  [
    session.state,
    session.email,
    session.accountId,
    sessionRevision,
    writesBlocked,
  ],
  () => {
    completed.value = false;
    void refresh();
  },
);

function close(saved = false): void {
  completed.value = saved;
  dismiss();
  emit("close");
}
</script>

<template>
  <AccountPreferencesPanel
    v-if="visible"
    wizard
    @dismiss="close()"
    @completed="close(true)"
  />
  <p v-else-if="completed && !writesBlocked" role="status">
    {{ t("profile.saved") }}
  </p>
</template>

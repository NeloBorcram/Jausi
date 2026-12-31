<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { dismissedWizardRevision } from "../../account/preferenceWizard";
import { sessionRevision, useSession } from "../../account/useSession";
import { useSessionContext } from "../../account/sessionContext";
import { writesBlocked } from "../../offline/offlineStatus";
import AccountPreferencesPanel from "../account/AccountPreferencesPanel.vue";

const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const session = useSession();
const completed = ref(false);
const saving = ref(false);
const context = useSessionContext();
const visible = computed(
  () =>
    session.state.value === "signedIn" &&
    !writesBlocked.value &&
    dismissedWizardRevision.value !== sessionRevision.value &&
    (saving.value || context.exposure.value?.preferenceWizard === true),
);
watch(
  [
    session.state,
    session.accountId,
    session.email,
    sessionRevision,
    writesBlocked,
  ],
  () => {
    completed.value = false;
    saving.value = false;
  },
);
function dismiss(): void {
  dismissedWizardRevision.value = sessionRevision.value;
}

function close(saved = false): void {
  saving.value = false;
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
    @saving="saving = $event"
  />
  <p v-else-if="completed && !writesBlocked" role="status">
    {{ t("profile.saved") }}
  </p>
</template>

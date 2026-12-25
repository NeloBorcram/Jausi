<script setup lang="ts">
import { ref, watch, useId, onBeforeUnmount } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { request } from "../../api/client";
import { createLinkedDeletion } from "../../account/linkedDeletion";
import {
  clearSession,
  sessionRevision,
  useSession,
} from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/linked-deletion/de.json";
import en from "../../i18n/linked-deletion/en.json";
const { t: deletionText } = useI18n({
  useScope: "local",
  messages: { de, en },
});
const router = useRouter();
const session = useSession();
const confirmed = ref(false);
const id = useId();
const flow = createLinkedDeletion(
  {
    read: async () => {
      const r = await requesdeletionText("get", "/account/deletion");
      return r.ok ? r.data : null;
    },
    start: async () => {
      const r = await requesdeletionText(
        "post",
        "/account/deletion/reauthenticate",
      );
      return r.ok ? r.data : null;
    },
    remove: async () => {
      const r = await requesdeletionText("post", "/account/deletion", {
        body: { confirmed: true },
      });
      return r.ok ? r.data : null;
    },
  },
  sessionRevision,
  (url) => window.location.assign(url),
  (status) => {
    clearSession();
    void router.replace({ name: "login", query: { deletion: status } });
  },
);
watch(
  [session.state, sessionRevision, writesBlocked],
  () => {
    confirmed.value = false;
    flow.reset();
    if (session.state.value === "signedIn" && !writesBlocked.value)
      void flow.load();
  },
  { immediate: true },
);
onBeforeUnmount(flow.reset);
</script>
<template>
  <section :aria-labelledby="id" class="surface">
    <h2 :id="id">{{ deletionText("title") }}</h2>
    <p v-if="!flow.capability.value?.enabled">
      {{ deletionText("unavailable") }}
    </p>
    <template v-else>
      <p>{{ deletionText("intro") }}</p>
      <button
        v-if="!flow.capability.value.canConfirm"
        type="button"
        class="button"
        :disabled="flow.busy.value || writesBlocked"
        @click="flow.start"
      >
        {{ deletionText("authenticate") }}
      </button>
      <template v-else>
        <label
          ><input
            v-model="confirmed"
            type="checkbox"
            :disabled="flow.busy.value || writesBlocked"
          />{{ deletionText("confirm") }}</label
        >
        <button
          type="button"
          class="button"
          :disabled="!confirmed || flow.busy.value || writesBlocked"
          @click="flow.remove(confirmed)"
        >
          {{ deletionText("delete") }}
        </button>
      </template>
    </template>
    <p v-if="flow.failed.value" role="alert">{{ deletionText("failed") }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { createFeaturePreferences } from "../../account/featurePreferences";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import de from "../../i18n/feature-preferences/de.json";
import en from "../../i18n/feature-preferences/en.json";

const { t: featureText } = useI18n({ useScope: "local", messages: { de, en } });
const id = useId();
const session = useSession();
const known = ref(false);
const { allowed, features, status, saving, refresh, setEnabled, invalidate } =
  createFeaturePreferences(
    session,
    async () => {
      const result = await request("get", "/account/feature-preferences");
      return result.ok ? result.data : null;
    },
    async (feature, enabled) => {
      if (feature !== "developer-preview") return null;
      const result = await request("patch", "/account/feature-preferences", {
        body: { feature, enabled },
      });
      return result.ok ? result.data : null;
    },
    sessionRevision,
    writesBlocked,
  );
const managed = computed(() =>
  features.value.some((row) => row.visibility === "VISIBLE_LOCKED"),
);

watch(features, (rows) => {
  if (rows.length) known.value = true;
});
watch(
  [session.state, session.email, sessionRevision, writesBlocked],
  () => {
    known.value = false;
    void refresh();
  },
  { immediate: true },
);
onUnmounted(invalidate);

function change(event: Event, previous: boolean): void {
  const input = event.target as HTMLInputElement;
  const requested = input.checked;
  input.checked = previous;
  void setEnabled("developer-preview", requested);
}
</script>

<template>
  <section
    v-if="features.length || (known && status === 'unavailable')"
    class="group feature-preferences"
    :aria-labelledby="id + '-title'"
  >
    <h2 :id="id + '-title'">{{ featureText("title") }}</h2>
    <div class="card feature-preferences__body">
      <p>{{ featureText("description") }}</p>
      <label
        v-for="control in features"
        :key="control.key"
        class="feature-preferences__control"
      >
        <input
          type="checkbox"
          :checked="control.enabled"
          :disabled="
            !allowed || saving || control.visibility !== 'VISIBLE_TOGGLEABLE'
          "
          :aria-describedby="
            control.visibility === 'VISIBLE_LOCKED'
              ? id + '-managed'
              : undefined
          "
          @change="change($event, control.enabled)"
        />
        <span>{{ featureText("preview") }}</span>
      </label>
      <p v-if="managed" :id="id + '-managed'">
        {{ featureText("managed") }}
      </p>
      <p v-if="saving" role="status">{{ featureText("saving") }}</p>
      <template v-else-if="status === 'unavailable'">
        <p role="alert">{{ featureText("unavailable") }}</p>
        <button
          type="button"
          class="btn-secondary"
          :disabled="!allowed"
          @click="refresh"
        >
          {{ featureText("refresh") }}
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.feature-preferences__body {
  padding: var(--space-3);
}
.feature-preferences__body p {
  overflow-wrap: anywhere;
}
.feature-preferences__control {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  cursor: pointer;
}
.feature-preferences__control input {
  flex: 0 0 auto;
}
</style>

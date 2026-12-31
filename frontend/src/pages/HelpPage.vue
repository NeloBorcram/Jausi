<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useSession } from "../account/useSession";
import { useAdminAccess } from "../account/useAdminAccess";
import { isOffline } from "../api/client";
import { helpAudience } from "./helpAudience";

const { t } = useI18n();
const session = useSession();
const { permissions } = useAdminAccess();
// The app already loads permission hints. Help never starts an extra request.
const audiences = computed(() =>
  helpAudience(session.state.value, isOffline.value, permissions.value),
);
const topics = [
  "start",
  "pantry",
  "recipes",
  "cooking",
  "shopping",
  "household",
  "account",
  "integrations",
  "troubleshooting",
] as const;
</script>

<template>
  <article class="help-page">
    <h1>{{ t("pages.help.title") }}</h1>
    <p>{{ t("help.intro") }}</p>
    <RouterLink
      v-if="session.state.value === 'signedOut'"
      :to="{ name: 'login' }"
      class="btn-primary help-start"
    >
      {{ t("help.signIn") }}
    </RouterLink>
    <section aria-labelledby="help-topics-heading">
      <h2 id="help-topics-heading">{{ t("help.topics") }}</h2>
      <details
        v-for="topic in topics"
        :key="topic"
        class="card help-topic"
        :open="topic === 'start'"
      >
        <summary>{{ t(`help.sections.${topic}.title`) }}</summary>
        <p>{{ t(`help.sections.${topic}.text`) }}</p>
      </details>
    </section>
    <section v-if="audiences.length" aria-labelledby="help-role-heading">
      <h2 id="help-role-heading">{{ t("help.roleTopics") }}</h2>
      <p>{{ t("help.roleHint") }}</p>
      <details
        v-for="audience in audiences"
        :key="audience"
        class="card help-topic"
      >
        <summary>{{ t(`help.sections.${audience}.title`) }}</summary>
        <p>{{ t(`help.sections.${audience}.text`) }}</p>
      </details>
      <RouterLink :to="{ name: 'admin' }">{{
        t("pages.admin.title")
      }}</RouterLink>
    </section>
  </article>
</template>

<style scoped>
.help-page {
  display: grid;
  gap: 1rem;
  max-width: 46rem;
  margin-inline: auto;
  overflow-wrap: anywhere;
}
.help-page h1,
.help-page h2,
.help-page p {
  margin: 0;
}
.help-start {
  justify-self: start;
}
.help-page section {
  display: grid;
  gap: 0.75rem;
}
.help-topic {
  padding: 1rem;
}
.help-topic summary {
  cursor: pointer;
  font-weight: 700;
  min-height: 44px;
  align-content: center;
}
.help-topic p {
  margin-top: 0.75rem;
  line-height: 1.65;
}
</style>

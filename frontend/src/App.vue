<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";
import { useI18n } from "vue-i18n";
import { computed } from "vue";
import { useSession } from "./account/useSession";
import OfflineBanner from "./offline/OfflineBanner.vue";

const { t } = useI18n();
const session = useSession();
// Login and register only when the server said there is no session; while the state is
// unknown (loading, offline, server error) the last known account stays in the navigation.
const showAccount = computed(
  () =>
    session.state.value === "signedIn" ||
    (session.state.value === "unknown" && session.email.value !== null),
);
const showLogin = computed(() => session.state.value === "signedOut");
</script>

<template>
  <header class="app-header">
    <RouterLink :to="{ name: 'pantry' }" class="brand">
      <img src="/favicon.svg" alt="" width="32" height="32" />
      {{ t("app.name") }}
    </RouterLink>
    <nav class="main-nav" :aria-label="t('nav.main')">
      <RouterLink :to="{ name: 'pantry' }">{{ t("nav.pantry") }}</RouterLink>
      <RouterLink :to="{ name: 'archive' }">{{ t("nav.archive") }}</RouterLink>
      <RouterLink v-if="showAccount" :to="{ name: 'account' }">
        {{ t("nav.account") }}
      </RouterLink>
      <template v-else-if="showLogin">
        <RouterLink :to="{ name: 'login' }">{{
          t("account.login")
        }}</RouterLink>
        <RouterLink :to="{ name: 'register' }">{{
          t("account.register")
        }}</RouterLink>
      </template>
    </nav>
  </header>
  <OfflineBanner />
  <main class="content">
    <RouterView />
  </main>
  <footer class="app-footer">
    <nav :aria-label="t('nav.legal')">
      <RouterLink :to="{ name: 'privacy' }">{{ t("nav.privacy") }}</RouterLink>
      <RouterLink :to="{ name: 'imprint' }">{{ t("nav.imprint") }}</RouterLink>
    </nav>
  </footer>
</template>

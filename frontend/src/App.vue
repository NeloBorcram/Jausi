<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";
import { useI18n } from "vue-i18n";
import { useSession } from "./account/useSession";
import { isOffline } from "./api/client";

const { t } = useI18n();
const session = useSession();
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
      <RouterLink v-if="session.email.value" :to="{ name: 'account' }">
        {{ t("nav.account") }}
      </RouterLink>
      <template v-else>
        <RouterLink :to="{ name: 'login' }">{{
          t("account.login")
        }}</RouterLink>
        <RouterLink :to="{ name: 'register' }">{{
          t("account.register")
        }}</RouterLink>
      </template>
    </nav>
  </header>
  <p v-if="isOffline" class="offline" role="status">
    {{ t("status.offline") }}
  </p>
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

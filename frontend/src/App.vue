<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { computed, onMounted, onUnmounted } from "vue";
import { recheckSignedOut, useSession } from "./account/useSession";
import OfflineBadge from "./offline/OfflineBadge.vue";

const { t } = useI18n();
const session = useSession();
const route = useRoute();
// The recipe sub pages are not nested under the archive route, so the router does not
// mark their navigation item by itself (#103).
const RECIPE_SUB_PAGES = ["recipe-create", "recipe", "recipe-edit"];
const recipeSubPage = computed(() =>
  RECIPE_SUB_PAGES.includes(String(route.name))
    ? { class: "router-link-active", "aria-current": "true" as const }
    : {},
);
// Login and register only when the server said there is no session; while the state is
// unknown (loading, offline, server error) the last known account stays in the navigation.
const showAccount = computed(
  () =>
    session.state.value === "signedIn" ||
    (session.state.value === "unknown" && session.email.value !== null),
);
const initial = computed(() =>
  (session.email.value || "?").charAt(0).toLocaleUpperCase(),
);
// The main destinations stay reachable in every state except "signed out".
const showNav = computed(() => session.state.value !== "signedOut");
const signedOut = computed(() => session.state.value === "signedOut");
// The login and register pages show only the logo: their form already offers both ways.
const formPage = computed(() =>
  ["login", "register"].includes(String(route.name)),
);
const logoOnly = computed(() => signedOut.value && formPage.value);

// Coming back to a signed-out tab, the header follows a sign-in made elsewhere.
function checkVisible(): void {
  if (document.visibilityState === "visible") void recheckSignedOut();
}
onMounted(() => {
  window.addEventListener("focus", recheckSignedOut);
  document.addEventListener("visibilitychange", checkVisible);
});
onUnmounted(() => {
  window.removeEventListener("focus", recheckSignedOut);
  document.removeEventListener("visibilitychange", checkVisible);
});
</script>

<template>
  <header class="app-header" :class="{ 'app-header--centered': logoOnly }">
    <RouterLink :to="{ name: 'pantry' }" class="brand">
      <img src="/favicon.svg" alt="" width="32" height="32" />
      {{ t("app.name") }}
    </RouterLink>
    <nav
      v-if="!logoOnly"
      class="main-nav"
      :class="{ 'main-nav--bar': showNav }"
      :aria-label="t('nav.main')"
    >
      <template v-if="showNav">
        <RouterLink :to="{ name: 'pantry' }">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 10h16l-1.5 10h-13z" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </svg>
          <span>{{ t("nav.pantry") }}</span>
        </RouterLink>
        <RouterLink :to="{ name: 'archive' }" v-bind="recipeSubPage">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
            <path d="M9 9h6M9 13h6" />
          </svg>
          <span>{{ t("nav.recipes") }}</span>
        </RouterLink>
      </template>
      <RouterLink v-else :to="{ name: 'login' }">{{
        t("account.login")
      }}</RouterLink>
    </nav>
    <OfflineBadge />
    <RouterLink
      v-if="showAccount"
      :to="{ name: 'account' }"
      class="account-link"
      :aria-label="t('nav.account')"
    >
      <span aria-hidden="true">{{ initial }}</span>
    </RouterLink>
  </header>
  <!-- Without the footer, the content itself ends above the bottom bar. -->
  <main class="content" :class="{ 'content--above-bar': showAccount }">
    <RouterView />
  </main>
  <!-- With a known account the legal links are on the account page instead. -->
  <footer
    v-if="!showAccount"
    class="app-footer"
    :class="{ 'app-footer--above-bar': showNav }"
  >
    <nav :aria-label="t('nav.legal')">
      <RouterLink :to="{ name: 'privacy' }">{{ t("nav.privacy") }}</RouterLink>
      <RouterLink :to="{ name: 'imprint' }">{{ t("nav.imprint") }}</RouterLink>
    </nav>
  </footer>
</template>

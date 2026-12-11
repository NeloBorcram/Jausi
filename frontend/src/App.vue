<script setup lang="ts">
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { computed, onMounted, onUnmounted } from "vue";
import { afterLoginTarget, loginRedirect } from "./account/returnTo";
import { recheckSignedOut, useSession } from "./account/useSession";
import { isPageHeld } from "./api/client";
import OfflineBadge from "./offline/OfflineBadge.vue";
import UpdateBanner from "./pwa/UpdateBanner.vue";
import { needRefresh } from "./pwa/updatePrompt";
import LanguageButton from "./components/LanguageButton.vue";

const { t } = useI18n();
const session = useSession();
const route = useRoute();
const router = useRouter();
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
// The login and register pages show only the logo: their form already offers both ways.
// This holds while the session is still loading too, so the logo does not jump.
const FORM_PAGES = ["login", "register"];
const formPage = computed(() => FORM_PAGES.includes(String(route.name)));
// Sub pages of the recipes get a back button left of the logo (#172 part 4). Edit leads to
// its recipe, detail and new to the archive, also without browser history.
const back = computed(() => {
  if (route.name === "recipe-edit")
    return {
      to: { name: "recipe", params: { id: route.params.id } },
      label: t("recipes.detail.backRecipe"),
    };
  if (route.name === "recipe" || route.name === "recipe-create")
    return { to: { name: "archive" }, label: t("recipes.detail.back") };
  return null;
});
// The recipe pages keep the slot for the button also on the archive, so the logo stays in
// place there; elsewhere the header needs the room for the offline badge at 320 px.
const backSlot = computed(
  () =>
    route.name === "archive" || RECIPE_SUB_PAGES.includes(String(route.name)),
);
// Word mark in two colours; the name itself comes from i18n and stays one word.
const mark = computed(() => {
  const name = t("app.name");
  return [name.slice(0, 3), name.slice(3)];
});
const logoOnly = computed(
  () => formPage.value && session.state.value !== "signedIn",
);

// Coming back to a tab, it follows a sign-in or sign-out made elsewhere.
async function followSession(): Promise<void> {
  const wasSignedIn = session.state.value === "signedIn";
  await recheckSignedOut();
  const current = router.currentRoute.value;
  if (session.state.value === "signedIn") {
    // Signed in elsewhere: login and register page lead on like after a login of their own.
    if (!wasSignedIn && FORM_PAGES.includes(String(current.name))) {
      await router.replace(afterLoginTarget(current.query));
    }
  } else if (session.state.value === "signedOut") {
    // Signed out elsewhere: no protected page stays, unless it holds unsaved input.
    if (current.meta.public || current.name === "not-found") return;
    // Before the first navigation there is no page to leave.
    if (current.matched.length === 0 || isPageHeld()) return;
    await router.replace(loginRedirect(current.fullPath));
  }
}
function checkVisible(): void {
  if (document.visibilityState === "visible") void followSession();
}
onMounted(() => {
  window.addEventListener("focus", followSession);
  document.addEventListener("visibilitychange", checkVisible);
});
onUnmounted(() => {
  window.removeEventListener("focus", followSession);
  document.removeEventListener("visibilitychange", checkVisible);
});
</script>

<template>
  <header class="app-header" :class="{ 'app-header--centered': logoOnly }">
    <div class="header-start">
      <!-- The slot keeps its width without a button, so the logo does not move. -->
      <span v-if="showAccount && backSlot" class="back-slot">
        <RouterLink v-if="back" :to="back.to" class="header-back">
          <span aria-hidden="true">{{ t("nav.backArrow") }}</span>
          {{ back.label }}
        </RouterLink>
      </span>
      <RouterLink :to="{ name: 'pantry' }" class="brand">
        <img src="/favicon.svg" alt="" width="32" height="32" />
        <!-- Vue drops the line breaks between the parts: one word "Jausi". -->
        <span class="brand-name">
          <span>{{ mark[0] }}</span>
          <span>{{ mark[1] }}</span>
        </span>
      </RouterLink>
    </div>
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
    <LanguageButton />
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
  <main
    class="content"
    tabindex="-1"
    :class="{
      'content--above-bar': showAccount,
      'content--update-banner': needRefresh,
    }"
  >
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
  <UpdateBanner />
</template>

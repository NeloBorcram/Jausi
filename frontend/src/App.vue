<script setup lang="ts">
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { computed, onMounted, onUnmounted, watch } from "vue";
import { afterLoginTarget, loginRedirect } from "./account/returnTo";
import {
  recheckSignedOut,
  sessionRevision,
  useSession,
} from "./account/useSession";
import { useAdminAccess } from "./account/useAdminAccess";
import { useExperiencePathHints } from "./account/experiencePaths";
import { isPageHeld } from "./api/client";
import OfflineBadge from "./offline/OfflineBadge.vue";
import UpdateBanner from "./pwa/UpdateBanner.vue";
import { needRefresh } from "./pwa/updatePrompt";
import AppIcon from "./components/AppIcon.vue";
import AccountMenu from "./components/AccountMenu.vue";
import BackButton from "./components/BackButton.vue";
import LanguageButton from "./components/LanguageButton.vue";
import { landingPageUrl } from "./landingPage";
import ThemeShortcut from "./theme/ThemeShortcut.vue";
import StagingNotice from "./staging/StagingNotice.vue";

const { t, locale } = useI18n();
const session = useSession();
const adminAccess = useAdminAccess();
const shoppingHints = useExperiencePathHints();
const adminAllowed = adminAccess.allowed;
const route = useRoute();
const router = useRouter();
const guestShoppingPage = computed(() => route.name === "shared-shopping");
// The recipe sub pages are not nested under the archive route, so the router does not
// mark their navigation item by itself (#103).
const RECIPE_SUB_PAGES = [
  "recipe-create",
  "recipe",
  "recipe-edit",
  "starter-recipe",
];
const cookingRecipe = computed(
  () =>
    route.name === "recipe" &&
    route.query.cook === "1" &&
    shoppingHints.visible("shopping-list"),
);
const cookingSubPage = computed(() =>
  cookingRecipe.value
    ? { class: "router-link-active", "aria-current": "true" as const }
    : {},
);
const recipeSubPage = computed(() =>
  RECIPE_SUB_PAGES.includes(String(route.name)) && !cookingRecipe.value
    ? { class: "router-link-active", "aria-current": "true" as const }
    : {},
);
// Login and register only when the server said there is no session; while the state is
// unknown (loading, offline, server error) the last known account stays in the navigation.
const showAccount = computed(
  () =>
    !guestShoppingPage.value &&
    (session.state.value === "signedIn" ||
      (session.state.value === "unknown" && session.email.value !== null)),
);
const initial = computed(() =>
  (session.email.value || "?").charAt(0).toLocaleUpperCase(),
);
// The main destinations stay reachable in every state except "signed out".
const showNav = computed(
  () => !guestShoppingPage.value && session.state.value !== "signedOut",
);
// The login and register pages show only the logo: their form already offers both ways.
// This holds while the session is still loading too, so the logo does not jump.
const FORM_PAGES = ["login", "register"];
const formPage = computed(() => FORM_PAGES.includes(String(route.name)));
// Sub pages get a round floating back button below the header (#243). Edit leads to its
// recipe, detail and new to the archive, the avatar, privacy and imprint pages to the
// account, also without browser history.
const back = computed(() => {
  if (route.name === "recipe-edit")
    return {
      to: { name: "recipe", params: { id: route.params.id } },
      name: t("recipes.detail.backRecipeLabel"),
    };
  if (cookingRecipe.value)
    return { to: { name: "cooking" }, name: t("cooking.back") };
  if (route.name === "starter-recipe")
    return {
      to: { name: "archive", query: { discover: "1" } },
      name: t("recipes.detail.backLabel"),
    };
  if (
    route.name === "recipe-create" &&
    typeof route.query.starter === "string" &&
    route.query.variant !== "copy"
  )
    return {
      to: { name: "starter-recipe", params: { id: route.query.starter } },
      name: t("recipes.detail.backRecipeLabel"),
    };
  if (route.name === "recipe" || route.name === "recipe-create")
    return { to: { name: "archive" }, name: t("recipes.detail.backLabel") };
  if (
    route.name === "account-avatar" ||
    route.name === "household" ||
    route.name === "help" ||
    route.name === "privacy" ||
    route.name === "imprint"
  )
    return { to: { name: "account" }, name: t("nav.backAccountLabel") };
  return null;
});
// Also while the session is still loading, so the button is there for the first Tab press.
const showBack = computed(() => showNav.value && back.value !== null);
// Word mark in two colours; the name itself comes from i18n and stays one word.
const mark = computed(() => {
  const name = t("app.name");
  return [name.slice(0, 3), name.slice(3)];
});
// Signed out there is no pantry to show: the logo leads to the landing page instead.
const signedOut = computed(() => session.state.value === "signedOut");
const landingUrl = computed(() => landingPageUrl(locale.value));
const logoOnly = computed(
  () =>
    guestShoppingPage.value ||
    (formPage.value && session.state.value !== "signedIn"),
);

// Coming back to a tab, it follows a sign-in or sign-out made elsewhere.
async function followSession(revalidateAdmin: boolean): Promise<void> {
  const wasSignedIn = session.state.value === "signedIn";
  await recheckSignedOut();
  if (revalidateAdmin) void adminAccess.refreshIfIdle();
  void shoppingHints.refresh();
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
let wasHidden = false;
function checkVisible(): void {
  if (document.visibilityState !== "visible") {
    wasHidden = true;
    return;
  }
  const returning = wasHidden;
  wasHidden = false;
  // Cookies may have changed in another tab. Re-confirm only on an actual return,
  // never on every route or on native picker focus. Preserve unsaved input.
  if (returning && session.state.value === "signedIn" && !isPageHeld()) {
    void session.load().then(() => followSession(true));
  } else void followSession(true);
}
function checkFocused(): void {
  // Native mobile pickers may temporarily take window focus without hiding the
  // document. Rechecking would clear the selected account or confirmation.
  // Returning from a hidden tab still triggers a fresh check via visibilitychange.
  void followSession(router.currentRoute.value.name !== "admin");
}
function reconnectAdmin(): void {
  void adminAccess.refreshIfIdle();
}
watch([session.state, session.email, sessionRevision], reconnectAdmin);
watch(
  () => route.name,
  () => void shoppingHints.refresh(),
);
watch([adminAllowed, adminAccess.checking], ([allowed, checking]) => {
  if (!allowed && !checking && route.name === "admin") {
    void router.replace({
      name: session.state.value === "signedIn" ? "pantry" : "login",
    });
  }
});
onMounted(() => {
  if (route.name !== "admin") reconnectAdmin();
  window.addEventListener("online", reconnectAdmin);
  window.addEventListener("offline", adminAccess.invalidate);
  window.addEventListener("focus", checkFocused);
  document.addEventListener("visibilitychange", checkVisible);
});
onUnmounted(() => {
  window.removeEventListener("online", reconnectAdmin);
  window.removeEventListener("offline", adminAccess.invalidate);
  window.removeEventListener("focus", checkFocused);
  document.removeEventListener("visibilitychange", checkVisible);
});
</script>

<template>
  <!-- First in the document, so it is the first Tab stop; it floats (fixed), not in the header. -->
  <BackButton v-if="showBack && back" :to="back.to" :label="back.name" />
  <header
    class="app-header"
    :class="{
      'app-header--centered': logoOnly,
    }"
  >
    <div class="header-start">
      <!-- One link element for both targets, so the logo does not flicker when the session loads. -->
      <RouterLink v-slot="{ href, navigate }" :to="{ name: 'pantry' }" custom>
        <a
          class="brand"
          :href="signedOut ? landingUrl : href"
          :aria-label="signedOut ? t('nav.about') : t('app.name')"
          @click="signedOut || navigate($event)"
        >
          <img src="/favicon.svg" alt="" width="32" height="32" />
          <!-- Vue drops the line breaks between the parts: one word "Jausi". -->
          <span class="brand-name">
            <span>{{ mark[0] }}</span>
            <span>{{ mark[1] }}</span>
          </span>
        </a>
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
          <AppIcon name="basket" />
          <span>{{ t("nav.pantry") }}</span>
        </RouterLink>
        <RouterLink :to="{ name: 'archive' }" v-bind="recipeSubPage">
          <AppIcon name="book" />
          <span>{{ t("nav.recipes") }}</span>
        </RouterLink>
        <RouterLink
          v-if="shoppingHints.visible('shopping-list')"
          :to="{ name: 'shopping' }"
        >
          <AppIcon name="shopping-cart" />
          <span>{{ t("shopping.nav") }}</span>
        </RouterLink>
        <RouterLink
          v-if="shoppingHints.visible('shopping-list')"
          :to="{ name: 'cooking' }"
          v-bind="cookingSubPage"
        >
          <AppIcon name="fork" />
          <span>{{ t("cooking.nav") }}</span>
        </RouterLink>
      </template>
      <RouterLink v-else :to="{ name: 'login' }">{{
        t("account.login")
      }}</RouterLink>
    </nav>
    <!-- Phones: the badge sits left of this group outside the flow, so it moves nothing. -->
    <div class="header-end">
      <OfflineBadge />
      <ThemeShortcut v-if="showAccount" />
      <LanguageButton />
      <AccountMenu
        v-if="showAccount"
        :initial="initial"
        :avatar="session.avatar.value"
        :email="session.email.value"
        :admin-console="adminAllowed"
        :household="shoppingHints.visible('household')"
      />
    </div>
  </header>
  <!-- Signed in, the legal links live in the account menu and page; the content ends above the bottom bar. -->
  <main
    class="content"
    tabindex="-1"
    :class="{
      'content--admin': route.name === 'admin',
      'content--above-bar': showAccount,
      'content--back': showBack,
      'content--update-banner': needRefresh,
    }"
  >
    <StagingNotice />
    <RouterView />
  </main>
  <footer
    v-if="!showAccount"
    class="app-footer"
    :class="{ 'app-footer--above-bar': showNav }"
  >
    <nav :aria-label="t('nav.footer')">
      <RouterLink :to="{ name: 'help' }">{{ t("nav.help") }}</RouterLink>
      <RouterLink :to="{ name: 'privacy' }">{{ t("nav.privacy") }}</RouterLink>
      <RouterLink :to="{ name: 'imprint' }">{{ t("nav.imprint") }}</RouterLink>
      <a v-if="signedOut" :href="landingUrl">{{ t("nav.about") }}</a>
    </nav>
  </footer>
  <UpdateBanner />
</template>

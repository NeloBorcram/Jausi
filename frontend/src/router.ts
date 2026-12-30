import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type RouterHistory,
} from "vue-router";
import { useSession } from "./account/useSession";
import { useAdminAccess } from "./account/useAdminAccess";
import { i18n } from "./i18n";

declare module "vue-router" {
  interface RouteMeta {
    /** i18n key of the page title shown in the browser tab */
    titleKey: string;
    /** reachable without login */
    public?: boolean;
  }
}

/** All MVP pages; each story fills only its own page file. */
export const routes: RouteRecordRaw[] = [
  { path: "/", redirect: { name: "pantry" } },
  {
    path: "/login",
    name: "login",
    component: () => import("./pages/account/LoginPage.vue"),
    meta: { titleKey: "pages.login.title", public: true },
  },
  {
    path: "/register",
    name: "register",
    component: () => import("./pages/account/RegisterPage.vue"),
    meta: { titleKey: "pages.register.title", public: true },
  },
  {
    path: "/account",
    name: "account",
    component: () => import("./pages/account/AccountPage.vue"),
    meta: { titleKey: "pages.account.title" },
  },
  {
    path: "/admin",
    name: "admin",
    component: () => import("./pages/admin/AdminPage.vue"),
    meta: { titleKey: "pages.admin.title" },
  },
  {
    path: "/account/avatar",
    name: "account-avatar",
    component: () => import("./pages/account/AvatarPage.vue"),
    meta: { titleKey: "pages.avatar.title" },
  },
  {
    path: "/pantry",
    name: "pantry",
    component: () => import("./pages/pantry/PantryPage.vue"),
    meta: { titleKey: "pages.pantry.title" },
  },
  {
    path: "/household",
    name: "household",
    component: () => import("./pages/household/HouseholdPage.vue"),
    meta: { titleKey: "pages.household.title" },
  },
  {
    path: "/join-household",
    name: "join-household",
    component: () => import("./pages/household/JoinHouseholdPage.vue"),
    meta: { titleKey: "pages.household.title", public: true },
  },
  {
    path: "/shopping",
    name: "shopping",
    component: () => import("./pages/shopping/ShoppingPage.vue"),
    meta: { titleKey: "pages.shopping.title" },
  },
  {
    path: "/cooking",
    name: "cooking",
    component: () => import("./pages/recipes/CookingPage.vue"),
    meta: { titleKey: "pages.cooking.title" },
  },
  {
    path: "/join-shopping",
    name: "join-shopping",
    component: () => import("./pages/shopping/JoinShoppingPage.vue"),
    meta: { titleKey: "pages.joinShopping.title", public: true },
  },
  {
    path: "/shared-shopping",
    name: "shared-shopping",
    component: () => import("./pages/shopping/SharedShoppingPage.vue"),
    meta: { titleKey: "pages.shopping.title", public: true },
  },
  {
    path: "/recipes",
    name: "archive",
    component: () => import("./pages/recipes/ArchivePage.vue"),
    meta: { titleKey: "pages.archive.title" },
  },
  {
    path: "/recipes/starter/:id",
    name: "starter-recipe",
    component: () => import("./pages/recipes/StarterRecipePage.vue"),
    meta: { titleKey: "pages.recipe.title" },
  },
  {
    path: "/recipes/integration",
    name: "recipe-integration",
    component: () => import("./pages/recipes/RecipeIntegrationPage.vue"),
    meta: { titleKey: "pages.recipeIntegration.title" },
  },
  {
    path: "/recipes/oauth-consent",
    name: "recipe-oauth-consent",
    component: () => import("./pages/recipes/RecipeOAuthConsentPage.vue"),
    meta: { titleKey: "pages.recipeOAuthConsent.title" },
  },
  {
    path: "/recipes/new",
    name: "recipe-create",
    component: () => import("./pages/recipes/RecipeCreatePage.vue"),
    meta: { titleKey: "pages.recipeCreate.title" },
  },
  {
    path: "/recipes/:id(\\d+)",
    name: "recipe",
    component: () => import("./pages/recipes/RecipePage.vue"),
    meta: { titleKey: "pages.recipe.title" },
  },
  {
    path: "/recipes/:id(\\d+)/edit",
    name: "recipe-edit",
    component: () => import("./pages/recipes/RecipeEditPage.vue"),
    meta: { titleKey: "pages.recipeEdit.title" },
  },
  {
    path: "/privacy",
    name: "privacy",
    component: () => import("./pages/legal/PrivacyPage.vue"),
    meta: { titleKey: "pages.privacy.title", public: true },
  },
  {
    path: "/imprint",
    name: "imprint",
    component: () => import("./pages/legal/ImprintPage.vue"),
    meta: { titleKey: "pages.imprint.title", public: true },
  },
  {
    // Unknown URLs keep their address and say so instead of silently opening the pantry.
    path: "/:path(.*)*",
    name: "not-found",
    component: () => import("./pages/NotFoundPage.vue"),
    meta: { titleKey: "pages.notFound.title" },
  },
];

import {
  clearStaleChunkMarker,
  isChunkLoadError,
  reloadForStaleChunk,
} from "./staleChunk";

export function createAppRouter(
  history: RouterHistory = createWebHistory(),
  waitForInitialSession: () => Promise<unknown> = () => Promise.resolve(),
) {
  const router = createRouter({ history, routes });
  const { state } = useSession();
  // Signed out, e.g. back after a logout: no account page without its account (#100).
  router.beforeEach((to) =>
    state.value === "signedOut" && !to.meta.public && to.name !== "not-found"
      ? { name: "login" }
      : true,
  );
  router.beforeEach(async (to) => {
    if (to.name !== "admin") return true;
    if (state.value === "unknown") {
      try {
        await waitForInitialSession();
      } catch {
        return { name: "login" };
      }
    }
    if (state.value !== "signedIn") return { name: "login" };
    const allowed = await useAdminAccess().refreshIfIdle();
    if (allowed) return true;
    return { name: state.value === "signedIn" ? "pantry" : "login" };
  });
  router.afterEach((to, _from, failure) => {
    setDocumentTitle(to.meta.titleKey);
    if (!failure) clearStaleChunkMarker();
  });
  // A page file missing after a new build: a full page load gets the new files.
  router.onError((error, to) => {
    if (isChunkLoadError(error)) reloadForStaleChunk(to.fullPath);
  });
  return router;
}

/** Browser tab title for a page title key, in the current UI language. */
export function setDocumentTitle(titleKey: string | undefined): void {
  if (typeof document !== "undefined" && titleKey) {
    document.title = i18n.global.t("app.documentTitle", {
      page: i18n.global.t(titleKey),
    });
  }
}

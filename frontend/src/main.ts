import { createApp, watch } from "vue";
import { listenForInteractiveActivity } from "./account/interactiveActivity";
import App from "./App.vue";
import { takePendingInvitation } from "./shopping/householdInvitation";
import { loginRedirect } from "./account/returnTo";
import { clearSession, useSession } from "./account/useSession";
import { onUnauthenticated } from "./api/client";
import { i18n, initialLocale } from "./i18n";
import { registerOfflineCleanup } from "./offline/offlineCache";
import { startOfflinePreload } from "./offline/offlinePreload";
import {
  listenForConnectionChanges,
  recheckWhileBlocked,
  watchServerWhileVisible,
} from "./offline/offlineStatus";
import { createAppRouter, setDocumentTitle } from "./router";
import { isChunkLoadError, reloadForStaleChunk } from "./staleChunk";
import { registerUpdatePrompt } from "./pwa/updatePrompt";
import { registerSW } from "virtual:pwa-register";
import "./style.css";
import "./theme/themes.css";
import { initializeTheme, refreshThemePolicy } from "./theme/preferences";

listenForInteractiveActivity();
const cachedTheme = initializeTheme();
const firstTheme = refreshThemePolicy(true);
// Apply cached policy before rendering; a new visitor waits only briefly for the current default.
const themeReady = cachedTheme
  ? Promise.resolve()
  : Promise.race([
      firstTheme,
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
window.addEventListener("online", () => void refreshThemePolicy(true));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refreshThemePolicy();
});

const router = createAppRouter(undefined, () => initialSession);
const session = useSession();
let redirecting = false;
onUnauthenticated(() => {
  // A known account means the session expired; a first visit is simply not signed in.
  const expired = session.email.value !== null;
  // The session expired or the account is gone: sign out locally as well.
  clearSession();
  // Several requests can answer 401 at once; only the first one redirects.
  if (redirecting) return;
  redirecting = true;
  // Wait for the first navigation: before it, the current route is the empty start location
  // and a direct link to a public page (e.g. /register) would be sent to the login page.
  void router
    .isReady()
    .then(async () => {
      const current = router.currentRoute.value;
      // The not-found view helps signed-out visitors as well.
      if (current.meta.public || current.name === "not-found") return;
      const target = expired
        ? loginRedirect(current.fullPath)
        : { name: "login" };
      await router.push(target).catch((error: unknown) => {
        // The login page file is gone (new build): load /login afresh.
        if (isChunkLoadError(error)) {
          reloadForStaleChunk(router.resolve(target).fullPath);
        }
      });
    })
    .finally(() => {
      redirecting = false;
    });
});

// The local copy for offline reading goes when the user is signed out (US-30 AK 3).
registerOfflineCleanup();
// The offline badge follows the browser's connection events without a page change.
listenForConnectionChanges(window);
// It also goes away once the server is reachable again, e.g. after a restart.
recheckWhileBlocked(document);
// An outage shows while the user is editing, not only on the next save (#161).
watchServerWhileVisible(document);
// After login, registration and on app start with a valid session the copy for offline
// reading is loaded in the background, without opening archive or pantry (#171).
watch(
  () => (session.state.value === "signedIn" ? session.email.value : null),
  (signedInAs) => {
    if (signedInAs !== null) startOfflinePreload();
  },
);
// Restores the signed-in state after a reload (US-24 AK 4).
const initialSession = session.load();
// An OIDC round trip returns to the app root. Resume the explicitly chosen invitation
// in this tab only, without ever putting the secret in a request URL.
void initialSession.then(async (outcome) => {
  if (!outcome.ok || session.state.value !== "signedIn") return;
  await router.isReady().catch(() => undefined);
  if (router.currentRoute.value.name !== "pantry") return;
  const code = takePendingInvitation();
  if (code) {
    await router.replace({ name: "join-shopping", hash: "#" + code });
  } else {
    const householdCode = takePendingInvitation("household");
    if (householdCode)
      await router.replace({
        name: "join-household",
        hash: "#" + householdCode,
      });
  }
});
void initialSession.then(async (outcome) => {
  // A reload offline after signing out offline: the device is signed out, so no protected
  // page stays (#173).
  if (outcome.ok || outcome.kind !== "offline") return;
  if (session.state.value !== "signedOut") return;
  await router.isReady().catch(() => undefined);
  const current = router.currentRoute.value;
  if (current.meta.public || current.name === "not-found") return;
  await router.replace({ name: "login" });
});

// Stored choice or browser language; detecting it does not store it as a choice (#180).
i18n.global.locale.value = initialLocale();
document.documentElement.lang = i18n.global.locale.value;
// The tab title follows a language switch on the current page.
watch(i18n.global.locale, () =>
  setDocumentTitle(router.currentRoute.value.meta.titleKey),
);
// Service worker for offline reading; a new version is announced, not loaded silently.
registerUpdatePrompt(registerSW);
const app = createApp(App).use(i18n).use(router);
// Mount once the first page is known: before that the route is the empty start location and
// the header would show its default form for a frame, e.g. on /login (#200). A failed first
// navigation still mounts the app.
void router
  .isReady()
  .catch(() => undefined)
  .then(() => themeReady)
  .then(() => app.mount("#app"));

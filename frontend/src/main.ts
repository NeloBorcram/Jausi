import { createApp } from "vue";
import App from "./App.vue";
import { clearSession, useSession } from "./account/useSession";
import { onUnauthenticated } from "./api/client";
import { i18n } from "./i18n";
import { registerOfflineCleanup } from "./offline/offlineCache";
import { createAppRouter } from "./router";
import "./style.css";

const router = createAppRouter();
onUnauthenticated(() => {
  // The session expired or the account is gone: sign out locally as well.
  clearSession();
  // Wait for the first navigation: before it, the current route is the empty start location
  // and a direct link to a public page (e.g. /register) would be sent to the login page.
  void router.isReady().then(() => {
    if (!router.currentRoute.value.meta.public) {
      void router.push({ name: "login" });
    }
  });
});

// The local copy for offline reading goes when the user is signed out (US-30 AK 3).
registerOfflineCleanup();
// Restores the signed-in state after a reload (US-24 AK 4).
void useSession().load();

document.documentElement.lang = i18n.global.locale.value;
createApp(App).use(i18n).use(router).mount("#app");

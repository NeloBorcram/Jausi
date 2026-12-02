import { createApp } from "vue";
import App from "./App.vue";
import { onUnauthenticated } from "./api/client";
import { i18n } from "./i18n";
import { createAppRouter } from "./router";
import "./style.css";

const router = createAppRouter();
onUnauthenticated(() => {
  if (!router.currentRoute.value.meta.public) {
    void router.push({ name: "login" });
  }
});

document.documentElement.lang = i18n.global.locale.value;
createApp(App).use(i18n).use(router).mount("#app");

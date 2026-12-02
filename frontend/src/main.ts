import { createApp } from "vue";
import App from "./App.vue";
import { setzeBeiNichtAngemeldet } from "./api/client";
import { erstelleRouter } from "./router";
import "./style.css";

const router = erstelleRouter();
setzeBeiNichtAngemeldet(() => {
  if (!router.currentRoute.value.meta.oeffentlich) {
    void router.push({ name: "anmelden" });
  }
});

createApp(App).use(router).mount("#app");

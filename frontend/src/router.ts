import {
  createRouter,
  createWebHistory,
  type RouteRecordRaw,
  type RouterHistory,
} from "vue-router";

declare module "vue-router" {
  interface RouteMeta {
    /** Seitentitel im Browser-Tab */
    titel: string;
    /** ohne Anmeldung erreichbar */
    oeffentlich?: boolean;
  }
}

/** Alle Seiten des MVP; jede Story füllt nur ihre eigene Seitendatei. */
export const routes: RouteRecordRaw[] = [
  { path: "/", redirect: { name: "vorrat" } },
  {
    path: "/anmelden",
    name: "anmelden",
    component: () => import("./pages/konto/AnmeldenSeite.vue"),
    meta: { titel: "Anmelden", oeffentlich: true },
  },
  {
    path: "/registrieren",
    name: "registrieren",
    component: () => import("./pages/konto/RegistrierenSeite.vue"),
    meta: { titel: "Konto anlegen", oeffentlich: true },
  },
  {
    path: "/konto",
    name: "konto",
    component: () => import("./pages/konto/KontoSeite.vue"),
    meta: { titel: "Konto" },
  },
  {
    path: "/vorrat",
    name: "vorrat",
    component: () => import("./pages/vorrat/VorratSeite.vue"),
    meta: { titel: "Vorrat" },
  },
  {
    path: "/archiv",
    name: "archiv",
    component: () => import("./pages/rezepte/ArchivSeite.vue"),
    meta: { titel: "Rezeptarchiv" },
  },
  {
    path: "/rezepte/neu",
    name: "rezept-anlegen",
    component: () => import("./pages/rezepte/RezeptAnlegenSeite.vue"),
    meta: { titel: "Rezept anlegen" },
  },
  {
    path: "/rezepte/:id(\\d+)",
    name: "rezept-anzeigen",
    component: () => import("./pages/rezepte/RezeptSeite.vue"),
    meta: { titel: "Rezept" },
  },
  {
    path: "/rezepte/:id(\\d+)/bearbeiten",
    name: "rezept-bearbeiten",
    component: () => import("./pages/rezepte/RezeptBearbeitenSeite.vue"),
    meta: { titel: "Rezept bearbeiten" },
  },
  {
    path: "/datenschutz",
    name: "datenschutz",
    component: () => import("./pages/rechtliches/DatenschutzSeite.vue"),
    meta: { titel: "Datenschutzerklärung", oeffentlich: true },
  },
  {
    path: "/impressum",
    name: "impressum",
    component: () => import("./pages/rechtliches/ImpressumSeite.vue"),
    meta: { titel: "Impressum", oeffentlich: true },
  },
  { path: "/:pfad(.*)*", redirect: { name: "vorrat" } },
];

export function erstelleRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({ history, routes });
  router.afterEach((to) => {
    if (typeof document !== "undefined" && to.meta.titel) {
      document.title = `${to.meta.titel} – Jausi`;
    }
  });
  return router;
}

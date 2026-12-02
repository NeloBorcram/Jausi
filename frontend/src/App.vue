<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";
import { offline } from "./api/client";
</script>

<template>
  <header class="kopf">
    <RouterLink to="/vorrat" class="marke">
      <img src="/favicon.svg" alt="" width="32" height="32" /> Jausi
    </RouterLink>
    <nav class="hauptnavigation" aria-label="Hauptnavigation">
      <RouterLink to="/vorrat">Vorrat</RouterLink>
      <RouterLink to="/archiv">Archiv</RouterLink>
      <RouterLink to="/konto">Konto</RouterLink>
    </nav>
  </header>
  <p v-if="offline" class="offline" role="status">Keine Internetverbindung</p>
  <main class="inhalt">
    <RouterView />
  </main>
  <footer class="fuss">
    <RouterLink to="/datenschutz">Datenschutz</RouterLink>
    <RouterLink to="/impressum">Impressum</RouterLink>
  </footer>
</template>

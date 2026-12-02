<script setup lang="ts">
import { onMounted, ref } from "vue";
import { anfrage } from "../../api/client";
import type { components } from "../../api/schema";

// Platzhalter: zeigt nur, dass Daten über den API-Client ankommen.
const eintraege = ref<components["schemas"]["Rezept"][]>([]);
const meldung = ref("");
onMounted(async () => {
  const ergebnis = await anfrage("get", "/rezepte");
  if (ergebnis.ok) eintraege.value = ergebnis.daten;
  else
    meldung.value =
      ergebnis.art === "offline" ? ergebnis.meldung : ergebnis.fehler.meldung;
});
</script>

<template>
  <h1>Rezeptarchiv</h1>
  <p class="platzhalter">Folgt mit Issue #6.</p>
  <p v-if="meldung" role="alert">{{ meldung }}</p>
  <ul>
    <li v-for="eintrag in eintraege" :key="eintrag.name">{{ eintrag.name }}</li>
  </ul>
</template>

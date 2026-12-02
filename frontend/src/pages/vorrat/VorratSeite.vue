<script setup lang="ts">
import { onMounted, ref } from "vue";
import { anfrage } from "../../api/client";
import type { components } from "../../api/schema";

// Platzhalter: zeigt nur, dass Daten über den API-Client ankommen.
const eintraege = ref<components["schemas"]["Vorratseintrag"][]>([]);
const meldung = ref("");
onMounted(async () => {
  const ergebnis = await anfrage("get", "/vorrat");
  if (ergebnis.ok) eintraege.value = ergebnis.daten;
  else
    meldung.value =
      ergebnis.art === "offline" ? ergebnis.meldung : ergebnis.fehler.meldung;
});
</script>

<template>
  <h1>Vorrat</h1>
  <p class="platzhalter">Folgt mit Issues #2, #1 und #3.</p>
  <p v-if="meldung" role="alert">{{ meldung }}</p>
  <ul>
    <li v-for="eintrag in eintraege" :key="eintrag.name">{{ eintrag.name }}</li>
  </ul>
</template>

<script setup lang="ts">
import { useId } from "vue";
import { useI18n } from "vue-i18n";
import de from "../i18n/theme/de.json";
import en from "../i18n/theme/en.json";
import ThemeSelect from "./ThemeSelect.vue";
import { themeEnforced } from "./preferences";

const { t: themeText } = useI18n({ useScope: "local", messages: { de, en } });
const selectId = useId();
</script>

<template>
  <section
    class="surface theme-preferences"
    :aria-labelledby="selectId + '-heading'"
  >
    <h2 :id="selectId + '-heading'">{{ themeText("title") }}</h2>
    <p :id="selectId + '-description'">
      {{ themeText(themeEnforced ? "enforcedDescription" : "description") }}
    </p>
    <label :for="selectId">{{ themeText("label") }}</label>
    <ThemeSelect :id="selectId" :aria-describedby="selectId + '-description'" />
  </section>
</template>

<style scoped>
.theme-preferences h2 {
  color: var(--violet-dark);
  font-size: 1.125rem;
  overflow-wrap: anywhere;
}
.theme-preferences select {
  min-width: 0;
  max-width: 100%;
  font-size: max(1rem, 16px);
}
</style>

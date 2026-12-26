<script setup lang="ts">
import { useI18n } from "vue-i18n";
import de from "../i18n/theme/de.json";
import en from "../i18n/theme/en.json";
import { selectedTheme, setTheme, themes } from "./preferences";

const { t } = useI18n({ useScope: "local", messages: { de, en } });
</script>

<template>
  <select
    :value="selectedTheme"
    @change="setTheme(($event.target as HTMLSelectElement).value)"
  >
    <option v-for="theme in themes" :key="theme" :value="theme">
      {{ t(theme) }}
    </option>
  </select>
</template>

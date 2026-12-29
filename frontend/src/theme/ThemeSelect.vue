<script setup lang="ts">
import { useI18n } from "vue-i18n";
import de from "../i18n/theme/de.json";
import en from "../i18n/theme/en.json";
import {
  explicitTheme,
  selectedTheme,
  setTheme,
  themeEnforced,
  themes,
} from "./preferences";

const { t: themeText } = useI18n({ useScope: "local", messages: { de, en } });
</script>

<template>
  <select
    :value="themeEnforced ? selectedTheme : (explicitTheme ?? 'default')"
    :disabled="themeEnforced"
    @change="setTheme(($event.target as HTMLSelectElement).value)"
  >
    <option value="default">{{ themeText("appDefault") }}</option>
    <option v-for="theme in themes" :key="theme" :value="theme">
      {{ themeText(theme) }}
    </option>
  </select>
</template>

<script setup lang="ts">
import { useId } from "vue";
import { useI18n } from "vue-i18n";
import de from "../i18n/theme/de.json";
import en from "../i18n/theme/en.json";
import { selectedTheme, setTheme, themes } from "./preferences";

const { t: themeText } = useI18n({ useScope: "local", messages: { de, en } });
const selectId = useId();
</script>

<template>
  <section
    class="surface theme-preferences"
    :aria-labelledby="selectId + '-heading'"
  >
    <h2 :id="selectId + '-heading'">{{ themeText("title") }}</h2>
    <p :id="selectId + '-description'">{{ themeText("description") }}</p>
    <label :for="selectId">{{ themeText("label") }}</label>
    <select
      :id="selectId"
      :value="selectedTheme"
      :aria-describedby="selectId + '-description'"
      @change="setTheme(($event.target as HTMLSelectElement).value)"
    >
      <option v-for="theme in themes" :key="theme" :value="theme">
        {{ themeText(theme) }}
      </option>
    </select>
  </section>
</template>

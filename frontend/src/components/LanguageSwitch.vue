<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useSession } from "../account/useSession";
import { type Locale, setLocale } from "../i18n";
import { startOfflinePreload } from "../offline/offlinePreload";

const { t, locale } = useI18n();
// Each option is labelled in its own language, so it is found in either UI language (#180).
const options = computed<{ locale: Locale; label: string }[]>(() => [
  { locale: "de", label: t("language.de") },
  { locale: "en", label: t("language.en") },
]);

/** Switches the language; the offline copy then holds catalog names in the new language (#180). */
function choose(next: Locale): void {
  if (next === locale.value) return;
  setLocale(next);
  if (useSession().email.value !== null) startOfflinePreload();
}
</script>

<template>
  <div class="language-switch" role="group" :aria-label="t('language.switch')">
    <button
      v-for="option in options"
      :key="option.locale"
      type="button"
      :lang="option.locale"
      :aria-pressed="locale === option.locale ? 'true' : 'false'"
      @click="choose(option.locale)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

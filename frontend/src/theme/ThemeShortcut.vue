<script setup lang="ts">
import { useI18n } from "vue-i18n";
import de from "../i18n/theme/de.json";
import en from "../i18n/theme/en.json";
import ThemeSelect from "./ThemeSelect.vue";
import { themeEnforced } from "./preferences";

const { t: themeText } = useI18n({ useScope: "local", messages: { de, en } });
</script>

<template>
  <div class="theme-shortcut">
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      />
      <path d="M12 5a7 7 0 0 1 0 14Z" />
    </svg>
    <ThemeSelect
      :aria-label="themeText(themeEnforced ? 'enforcedTitle' : 'shortcut')"
      :title="themeText(themeEnforced ? 'enforcedTitle' : 'shortcut')"
    />
  </div>
</template>

<style scoped>
.theme-shortcut {
  position: relative;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  color: var(--violet-dark);
  border: 1px solid var(--border-strong);
  border-radius: 50%;
}
/* Keep the native picker as the entire touch target, including on iOS. */
.theme-shortcut select {
  position: absolute;
  inset: -1px;
  width: 44px;
  height: 44px;
  padding: 0;
  opacity: 0;
  cursor: pointer;
  font-size: max(1rem, 16px);
}
.theme-shortcut select:disabled {
  cursor: not-allowed;
}
.theme-shortcut:focus-within {
  outline: 3px solid var(--theme-focus, currentColor);
  outline-offset: 2px;
}
</style>

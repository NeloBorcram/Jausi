<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { useSession } from "../account/useSession";
import { type Locale, setLocale } from "../i18n";
import { startOfflinePreload } from "../offline/offlinePreload";

/**
 * #199: the language button "DE ▾" in the header. A disclosure button with a list of both
 * languages, each labelled in its own language. No hover opening, no role=menu.
 */
const { t, locale } = useI18n();
const open = ref(false);
const root = ref<HTMLElement | null>(null);
const button = ref<HTMLButtonElement | null>(null);
const listId = useId();

const options = computed<{ locale: Locale; label: string }[]>(() => [
  { locale: "de", label: t("language.de") },
  { locale: "en", label: t("language.en") },
]);

function close(focusButton: boolean): void {
  open.value = false;
  if (focusButton) button.value?.focus();
}

function toggle(): void {
  open.value = !open.value;
}

/** Switches the language; the offline copy then holds catalog names in the new language (#180). */
function choose(next: Locale): void {
  if (next !== locale.value) {
    setLocale(next);
    if (useSession().email.value !== null) startOfflinePreload();
  }
  close(false);
  void nextTick(() => button.value?.focus());
}

function closeOnEscape(event: KeyboardEvent): void {
  if (open.value && event.key === "Escape") close(true);
}

function closeOnOutsideTap(event: PointerEvent): void {
  if (open.value && !root.value?.contains(event.target as Node)) close(false);
}

onMounted(() => {
  document.addEventListener("keydown", closeOnEscape);
  document.addEventListener("pointerdown", closeOnOutsideTap);
});
onUnmounted(() => {
  document.removeEventListener("keydown", closeOnEscape);
  document.removeEventListener("pointerdown", closeOnOutsideTap);
});
</script>

<template>
  <div ref="root" class="language">
    <button
      ref="button"
      type="button"
      class="language-button"
      :aria-label="t('language.button')"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="listId"
      @click="toggle"
    >
      <span class="language-pill">
        <span>{{ t("language.short") }}</span>
        <svg
          viewBox="0 0 10 10"
          aria-hidden="true"
          focusable="false"
          :class="{ 'language-chevron--open': open }"
          class="language-chevron"
        >
          <path d="M2 3.5 5 6.5 8 3.5" />
        </svg>
      </span>
    </button>
    <ul v-show="open" :id="listId" class="language-list">
      <li v-for="option in options" :key="option.locale">
        <button
          type="button"
          :lang="option.locale"
          :aria-current="locale === option.locale ? 'true' : undefined"
          @click="choose(option.locale)"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
            class="language-check"
          >
            <path d="M5 12.5 10 17.5 19 7" />
          </svg>
          {{ option.label }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Fixed width, so the header can reserve its place next to the badge. */
.language {
  position: relative;
  flex: none;
  width: 3.5rem;
}
/* The hit area is 44 x 44 px; the visible pill inside is 30 px high. */
.language-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
.language-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 30px;
  padding: 0 0.55rem;
  border: 1px solid #c9b6e4;
  border-radius: 2rem;
  background: #efe7f8;
  color: var(--violet-dark);
  font-size: 0.875rem;
  font-weight: 700;
}
/* The global button:hover rule would fill the whole 44 x 44 px hit area; only the pill darkens. */
.language-button:hover:not(:disabled) {
  background: none;
}
.language-button:hover .language-pill {
  background: #e4d8f3;
}
.language-button:active .language-pill {
  background: #d8c8ee;
}
/* The focus ring follows the pill instead of the rectangular hit area. */
.language-button:focus-visible {
  outline: none;
}
.language-button:focus-visible .language-pill {
  outline: 3px solid var(--violet);
  outline-offset: 2px;
}
.language-chevron {
  width: 10px;
  height: 10px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.15s;
}
.language-chevron--open {
  transform: rotate(180deg);
}
/* Right-aligned below the button, over the content; the header keeps its height. */
.language-list {
  position: absolute;
  top: 100%;
  right: 0;
  z-index: 30;
  min-width: 10rem;
  margin: 0;
  padding: var(--space-1) 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: 0 4px 16px rgb(0 0 0 / 18%);
}
.language-list button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 0 var(--space-3) 0 var(--space-2);
  border: 0;
  border-radius: 0;
  background: none;
  color: var(--text);
  font: inherit;
  font-weight: 400;
  text-align: left;
  cursor: pointer;
}
.language-list button:hover {
  background: #efe7f8;
}
.language-list button[aria-current="true"] {
  font-weight: 700;
}
.language-check {
  flex: none;
  width: 1.1rem;
  height: 1.1rem;
  fill: none;
  stroke: var(--violet);
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  visibility: hidden;
}
[aria-current="true"] > .language-check {
  visibility: visible;
}
</style>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { proxyAnswered } from "../api/client";
import { copySince, writesBlocked } from "./offlineStatus";

/**
 * US-30: the offline notice in the page header. A tap on the badge explains why nothing can
 * be changed and names the time of the local copy. After reconnecting it says so briefly.
 */
const RECONNECTED_MS = 4000;

const { t, locale } = useI18n();
const open = ref(false);
// Opened by a click or Enter: stays until toggled, Escape or an outside tap. Opened by
// hovering alone: closes when the pointer leaves.
const pinned = ref(false);
const reconnected = ref(false);
const badge = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const panelId = useId();
const titleId = useId();
const descriptionId = useId();
let timer: ReturnType<typeof setTimeout> | undefined;

const time = computed(() =>
  copySince.value === null
    ? null
    : new Intl.DateTimeFormat(locale.value, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(copySince.value),
);

watch(writesBlocked, (blocked) => {
  clearTimeout(timer);
  close();
  // Leaving a page with the local copy lifts the block although a proxy still answers.
  reconnected.value = !blocked && !proxyAnswered.value;
  if (reconnected.value) {
    timer = setTimeout(() => (reconnected.value = false), RECONNECTED_MS);
  }
});

const LEAVE_MS = 150;
let leaveTimer: ReturnType<typeof setTimeout> | undefined;

function close(): void {
  clearTimeout(leaveTimer);
  open.value = false;
  pinned.value = false;
}

function toggle(): void {
  clearTimeout(leaveTimer);
  if (open.value && pinned.value) {
    close();
  } else {
    open.value = true;
    pinned.value = true;
  }
}

function hoverIn(event: PointerEvent): void {
  if (event.pointerType !== "mouse") return;
  clearTimeout(leaveTimer);
  open.value = true;
}

function hoverOut(event: PointerEvent): void {
  if (event.pointerType !== "mouse" || pinned.value) return;
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(close, LEAVE_MS);
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") close();
}

function closeOnOutsideTap(event: PointerEvent): void {
  const target = event.target as Node;
  if (badge.value?.contains(target) || panel.value?.contains(target)) return;
  close();
}

/** The focus moved on: close, so the explanation never hides the focused element. */
function closeOnFocusLeft(event: FocusEvent): void {
  if (event.relatedTarget !== null) close();
}

onMounted(() => {
  document.addEventListener("keydown", closeOnEscape);
  document.addEventListener("pointerdown", closeOnOutsideTap);
});
onUnmounted(() => {
  clearTimeout(timer);
  clearTimeout(leaveTimer);
  document.removeEventListener("keydown", closeOnEscape);
  document.removeEventListener("pointerdown", closeOnOutsideTap);
});
</script>

<template>
  <!-- Permanent live region: only its content changes, so screen readers announce it. -->
  <div
    role="status"
    :class="writesBlocked || reconnected ? 'connection' : 'connection-idle'"
  >
    <button
      v-if="writesBlocked"
      ref="badge"
      type="button"
      class="offline-badge"
      :aria-label="t('offline.badgeLabel')"
      :aria-expanded="open"
      :aria-controls="open ? panelId : undefined"
      :aria-describedby="descriptionId"
      @click="toggle"
      @pointerenter="hoverIn"
      @pointerleave="hoverOut"
      @focusout="closeOnFocusLeft"
    >
      <span>{{ t("status.offline") }}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
    </button>
    <span v-else-if="reconnected" class="reconnected">
      {{ t("offline.reconnected") }}
    </span>
  </div>
  <div
    v-if="writesBlocked && open"
    :id="panelId"
    ref="panel"
    role="note"
    :aria-labelledby="titleId"
    class="panel"
    @pointerenter="hoverIn"
    @pointerleave="hoverOut"
  >
    <div>
      <p :id="titleId">
        <strong>{{ t("offline.readOnlyTitle") }}</strong>
      </p>
      <p>{{ t("offline.explanation") }}</p>
      <p v-if="time">{{ t("offline.copyDate", { time }) }}</p>
    </div>
  </div>
  <!-- Description of the badge, also while the popover is closed (hidden from view). -->
  <p v-if="writesBlocked" :id="descriptionId" hidden>
    {{ t("offline.explanation") }}
  </p>
</template>

<style scoped>
.connection {
  margin-left: auto;
}
.connection-idle {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.offline-badge,
.reconnected {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  margin: 0;
  padding: 0 0.7rem;
  border: 0;
  border-radius: 2rem;
  font-size: 0.875rem;
  font-weight: 700;
}
.offline-badge {
  background: #fbe3c7;
  color: #5a3300;
}
.offline-badge:hover:not(:disabled) {
  background: #f6d5ac;
}
.offline-badge svg {
  flex: none;
  width: 1.1rem;
  height: 1.1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
}
.reconnected {
  background: #e3f1cc;
  color: #2f5a0a;
}
/* Popover over the content below the header (the header is positioned while offline). It
   takes no room in the header and stays inside the window. */
.panel {
  position: absolute;
  top: 100%;
  right: var(--space-3);
  z-index: 20;
  box-sizing: border-box;
  width: 20rem;
  max-width: calc(100vw - 2 * var(--space-3));
  margin-top: var(--space-1, 0.25rem);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--text);
  color: #fff;
  font-size: 0.9rem;
  box-shadow: 0 4px 16px rgb(0 0 0 / 25%);
}
.panel p {
  margin: 0.2rem 0;
}
/* Phones, signed in: brand, badge and account link keep one line. From 340 px the badge
   shrinks to its icon (the label stays for screen readers); below, the words stay in two
   short lines. */
@media (max-width: 29.9375rem) {
  .app-header:has(.account-link) .offline-badge {
    min-width: 44px;
    justify-content: center;
    padding: 0 0.7rem;
  }
  .app-header:has(.account-link) .offline-badge span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
@media (max-width: 21.1875rem) {
  .app-header:has(.account-link) .offline-badge {
    max-width: 5.5rem;
    padding: 0 0.5rem;
    font-size: 0.75rem;
    line-height: 1.1;
    text-align: center;
  }
  .app-header:has(.account-link) .offline-badge span {
    position: static;
    width: auto;
    height: auto;
    overflow: visible;
    clip-path: none;
  }
  .app-header:has(.account-link) .offline-badge svg {
    display: none;
  }
}
</style>

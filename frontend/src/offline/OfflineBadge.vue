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
  // A badge appearing under a resting pointer must not open by hover (#166).
  pointerMoved = false;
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

// Hover opens only after a real movement over the badge since it appeared (#166).
let pointerMoved = false;

function badgeEnter(event: PointerEvent): void {
  if (pointerMoved) hoverIn(event);
}

function badgeMove(event: PointerEvent): void {
  if (pointerMoved || event.pointerType !== "mouse") return;
  pointerMoved = true;
  hoverIn(event);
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
      @pointerenter="badgeEnter"
      @pointermove="badgeMove"
      @pointerleave="hoverOut"
      @focusout="closeOnFocusLeft"
    >
      <span>{{ t("offline.badgeShort") }}</span>
      <!-- Crossed-out cloud: one icon for "offline" at every width. -->
      <svg
        viewBox="0 0 24 24"
        data-icon="cloud-off"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M7 18h10.5a3.5 3.5 0 0 0 1.6-6.6A6 6 0 0 0 8.2 8.6 4.7 4.7 0 0 0 7 18z"
        />
        <path d="M3 3l18 18" />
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
/* Phones (#165): the crossed-out cloud plus "Offline"; the label stays for screen
   readers. */
@media (max-width: 29.9375rem) {
  .offline-badge {
    min-width: 44px;
    padding: 0 0.6rem;
    gap: 0.3rem;
  }
}
</style>

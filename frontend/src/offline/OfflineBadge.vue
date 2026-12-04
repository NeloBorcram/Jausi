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
const reconnected = ref(false);
const badge = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const panelId = useId();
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
  open.value = false;
  // Leaving a page with the local copy lifts the block although a proxy still answers.
  reconnected.value = !blocked && !proxyAnswered.value;
  if (reconnected.value) {
    timer = setTimeout(() => (reconnected.value = false), RECONNECTED_MS);
  }
});

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") open.value = false;
}

function closeOnOutsideTap(event: PointerEvent): void {
  const target = event.target as Node;
  if (badge.value?.contains(target) || panel.value?.contains(target)) return;
  open.value = false;
}

/** The focus moved on: close, so the explanation never hides the focused element. */
function closeOnFocusLeft(event: FocusEvent): void {
  if (event.relatedTarget !== null) open.value = false;
}

onMounted(() => {
  document.addEventListener("keydown", closeOnEscape);
  document.addEventListener("pointerdown", closeOnOutsideTap);
});
onUnmounted(() => {
  clearTimeout(timer);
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
      @click="open = !open"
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
  <div v-if="writesBlocked && open" :id="panelId" ref="panel" class="panel">
    <div>
      <p>
        <strong>{{ t("offline.readOnlyTitle") }}</strong>
      </p>
      <p>{{ t("offline.explanation") }}</p>
      <p v-if="time">{{ t("offline.copyDate", { time }) }}</p>
    </div>
  </div>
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
/* A row of its own below the header line: it pushes the content down instead of covering it. */
.panel {
  display: flex;
  flex-basis: 100%;
  justify-content: flex-end;
  order: 2;
}
.panel > div {
  max-width: 20rem;
  margin-top: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--text);
  color: #fff;
  font-size: 0.9rem;
}
.panel p {
  margin: 0.2rem 0;
}
/* Phones: brand, badge and account link do not fit in one line. The badge takes the second
   line and the account link stays in the first. */
@media (max-width: 23.9375rem) {
  .connection {
    order: 1;
    flex-basis: 100%;
    text-align: right;
  }
}
</style>

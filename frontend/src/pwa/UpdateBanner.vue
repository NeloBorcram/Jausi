<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { applyUpdate, dismiss, needRefresh } from "./updatePrompt";

const { t } = useI18n();

// The element focused before focus moved into the notice; "Close" returns there.
let previous: HTMLElement | null = null;

function onFocusIn(event: FocusEvent): void {
  const from = event.relatedTarget;
  const root = event.currentTarget as HTMLElement;
  if (from instanceof HTMLElement && !root.contains(from)) previous = from;
  else if (from === null) previous = null;
}

function close(): void {
  const target = previous;
  previous = null;
  dismiss(target);
}
</script>

<template>
  <div
    v-if="needRefresh"
    class="update-banner"
    role="status"
    data-focus-return
    @focusin="onFocusIn"
  >
    <span>{{ t("update.available") }}</span>
    <button type="button" @click="applyUpdate">{{ t("update.reload") }}</button>
    <button
      type="button"
      class="update-banner__close"
      :aria-label="t('update.close')"
      @click="close"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M6 6l12 12M18 6L6 18"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</template>

<style scoped>
/* Fixed at the bottom; on phones above the navigation bar, so it covers no control.
   Its height is --update-banner-height (style.css); the content keeps that room below. */
.update-banner {
  position: fixed;
  inset: auto var(--space-3) var(--space-3) var(--space-3);
  z-index: 20;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  max-width: 32rem;
  min-height: calc(44px + 2 * var(--space-2));
  box-sizing: border-box;
  margin: 0 auto;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--text);
  color: #fff;
}
.update-banner > span {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.update-banner__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
}
.update-banner__close svg {
  width: 20px;
  height: 20px;
}
@media (max-width: 1023.98px) {
  .update-banner {
    bottom: calc(56px + var(--space-3) + env(safe-area-inset-bottom));
  }
}
</style>

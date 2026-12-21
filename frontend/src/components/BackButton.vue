<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute, type RouteLocationRaw } from "vue-router";
import AppIcon from "./AppIcon.vue";

// Round floating back button below the header (#243). Icon only: the accessible name
// (from i18n, names the target) comes in as `label`. The page reserves room for it with
// the class `content--back` on main.
defineProps<{ to: RouteLocationRaw; label: string }>();

// Auto-hide while scrolling down (decision 21.12.): shown near the page start and when
// scrolling up, hidden only visually (opacity/transform, see style.css) so it stays in the
// Tab order and the accessibility tree. Keyboard focus shows it again via CSS.
const NEAR_TOP = 72;
const MIN_DOWN = 8;
const hidden = ref(false);
let lastY = 0;
let frame = 0;
let focusAt = -Infinity;

// Scrolling caused by moving the keyboard focus (the browser scrolls the target into view)
// is not a gesture and must not toggle the button.
function onFocusIn() {
  focusAt = performance.now();
}

function update() {
  frame = 0;
  const y = window.scrollY;
  if (y < 0) return; // rubber band / overscroll
  if (performance.now() - focusAt < 200 && y >= NEAR_TOP) {
    lastY = y;
    return;
  }
  if (y < NEAR_TOP) {
    hidden.value = false;
    lastY = y;
  } else if (y - lastY > MIN_DOWN) {
    hidden.value = true;
    lastY = y;
  } else if (y < lastY) {
    hidden.value = false;
    lastY = y;
  }
}

function onScroll() {
  if (!frame) frame = requestAnimationFrame(update);
}

onMounted(() => {
  lastY = Math.max(0, window.scrollY);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("focusin", onFocusIn);
});

onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("focusin", onFocusIn);
  if (frame) cancelAnimationFrame(frame);
});

// A new page starts with a visible button.
const route = useRoute();
watch(
  () => route.fullPath,
  () => {
    hidden.value = false;
    lastY = Math.max(0, window.scrollY);
  },
);
</script>

<template>
  <RouterLink
    :to="to"
    class="back-button"
    :class="{ 'back-button--hidden': hidden }"
    :aria-label="label"
    :title="label"
  >
    <AppIcon name="chevron-left" :size="24" />
  </RouterLink>
</template>

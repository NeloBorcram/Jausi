<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";

/**
 * Message of a failed change. It scrolls itself into the free area of the screen when it
 * appears; the scroll paddings of the page keep it clear of the sticky header and the
 * bottom bars (US-30).
 */
const alert = ref<HTMLElement | null>(null);
onMounted(async () => {
  // Wait for what appears with it, e.g. the header badge.
  await nextTick();
  alert.value?.scrollIntoView({ block: "nearest" });
});
</script>

<template>
  <p ref="alert" role="alert"><slot /></p>
</template>

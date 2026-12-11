<script setup lang="ts">
/** Offline hint inside a page: says what cannot be done while offline (style B, #172). */
</script>

<template>
  <p class="offline-hint">
    <!-- Crossed-out cloud, the same icon as the badge in the header. -->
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
    <span><slot /></span>
  </p>
</template>

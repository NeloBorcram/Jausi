<script lang="ts">
export type IconName =
  | "basket"
  | "book"
  | "user"
  | "smile"
  | "shield"
  | "file-text"
  | "log-out"
  | "trash"
  | "pencil"
  | "plus"
  | "search"
  | "chevron-left"
  | "chevron-right"
  | "check"
  | "globe";
</script>

<script setup lang="ts">
defineProps<{ name: IconName; size?: number }>();
</script>

<template>
  <svg v-if="false" />
</template>

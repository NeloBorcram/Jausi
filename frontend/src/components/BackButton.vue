<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";
import AppIcon from "./AppIcon.vue";

// Round floating back button below the header (#243). Icon only: the accessible name
// (from i18n, names the target) comes in as `label`. The page reserves room for it with
// the class `content--back` on main.
defineProps<{ to: RouteLocationRaw; label: string }>();
</script>

<template>
  <RouterLink :to="to" class="back-button" :aria-label="label" :title="label">
    <AppIcon name="chevron-left" :size="24" />
  </RouterLink>
</template>

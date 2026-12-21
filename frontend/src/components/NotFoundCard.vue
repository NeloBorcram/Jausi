<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";
import AppIcon from "./AppIcon.vue";

// "Not found" on a sub page: the notice card (#267) in a warm orange, not red, because
// nothing was done wrong. The title is the page heading; the button leads back.
defineProps<{
  title: string;
  text?: string;
  to: RouteLocationRaw;
  buttonLabel: string;
  alert?: boolean;
}>();
</script>

<template>
  <div
    class="ui-card not-found-card back-clear"
    :role="alert ? 'alert' : undefined"
  >
    <span class="ui-tile ui-tile--orange not-found-tile">
      <AppIcon name="search" :size="24" />
    </span>
    <h1 class="not-found-title">{{ title }}</h1>
    <p v-if="text" class="not-found-text">{{ text }}</p>
    <RouterLink :to="to" class="btn-secondary not-found-button">{{
      buttonLabel
    }}</RouterLink>
  </div>
</template>

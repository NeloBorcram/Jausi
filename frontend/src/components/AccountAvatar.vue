<script setup lang="ts">
import { computed } from "vue";
import { figureSrc } from "../account/avatars";

/**
 * The round avatar: the chosen mascot figure (#174) or, without one, the initial of the
 * account's address on violet. Decorative; the surrounding control names it.
 */
const props = defineProps<{ initial: string; avatar?: string | null }>();
const src = computed(() => figureSrc(props.avatar ?? null));
</script>

<template>
  <span class="account-avatar" :class="{ figure: src }" aria-hidden="true">
    <img v-if="src" :src="src" alt="" width="192" height="192" />
    <template v-else>{{ initial }}</template>
  </span>
</template>

<style scoped>
.account-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  box-sizing: border-box;
  width: var(--avatar-size, 40px);
  height: var(--avatar-size, 40px);
  border-radius: 50%;
  background: var(--violet);
  color: #fff;
  font-size: calc(var(--avatar-size, 40px) * 0.45);
  font-weight: 700;
  line-height: 1;
}
/* A figure sits on cream so it stays visible on violet; the ring is the brand violet. */
.account-avatar.figure {
  background: var(--surface);
  border: 2px solid var(--violet);
  overflow: hidden;
}
.account-avatar img {
  display: block;
  width: 86%;
  height: 86%;
  object-fit: contain;
}
</style>

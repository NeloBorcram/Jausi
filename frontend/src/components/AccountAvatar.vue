<script setup lang="ts">
/**
 * The round avatar: for now the initial of the account's address on violet. The picture of
 * the chosen figure (#174) takes its place here. Decorative; the surrounding control names it.
 */
defineProps<{ initial: string }>();
</script>

<template>
  <span class="account-avatar" aria-hidden="true">{{ initial }}</span>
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
</style>

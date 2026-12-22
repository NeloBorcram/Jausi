<script setup lang="ts">
defineProps<{
  figure: string;
  title: string;
  text?: string;
  info?: boolean;
}>();
</script>

<template>
  <div class="state-card" :role="info ? 'status' : undefined">
    <img
      class="state-card__figure"
      :src="figure"
      alt=""
      width="96"
      height="96"
    />
    <p class="state-card__title">{{ title }}</p>
    <p v-if="text" class="state-card__text">{{ text }}</p>
    <div v-if="$slots.actions" class="state-card__actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.state-card__title {
  margin: 0;
  color: #4a3270;
  font-size: 18px;
  font-weight: 800;
  text-wrap: balance;
  overflow-wrap: break-word;
}
.state-card__text {
  margin: 0;
  color: #5d5462;
  font-size: 16px;
  text-wrap: balance;
}
.state-card__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 4px;
}
</style>

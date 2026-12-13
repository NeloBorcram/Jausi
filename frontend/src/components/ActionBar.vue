<script setup lang="ts">
defineProps<{
  modelValue: string;
  placeholder: string;
  actionLabel: string;
  variant: "vorrat" | "rezepte";
  shortLabel?: string;
  longLabel?: string;
}>();
defineEmits<{ "update:modelValue": [value: string] }>();
</script>

<template>
  <div />
</template>

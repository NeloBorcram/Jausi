<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { writesBlocked } from "../../offline/offlineStatus";

/**
 * Save and Cancel of one section on the recipe page (#241): Save first; stacked at full width
 * on phones, side by side from 480 px; both 48 px high. Save is the submit button of the
 * section's form and is off while saving or without a connection.
 */
defineProps<{
  saving: boolean;
  /** On the violet head card: light buttons instead of violet ones. */
  onDark?: boolean;
}>();
defineEmits<{ cancel: [] }>();
const { t } = useI18n();
</script>

<template>
  <div class="section-actions" :class="{ 'on-dark': onDark }">
    <button
      type="submit"
      class="act act-save"
      :disabled="saving || writesBlocked"
    >
      {{ saving ? t("recipes.form.saving") : t("recipes.form.save") }}
    </button>
    <button type="button" class="act act-cancel" @click="$emit('cancel')">
      {{ t("recipes.form.cancel") }}
    </button>
  </div>
</template>

<style scoped>
.section-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: var(--space-3);
}
.act {
  flex: 1;
  min-height: 48px;
  margin: 0;
  padding: 0 20px;
  border: 1.5px solid var(--violet);
  border-radius: 999px;
  font-weight: 700;
}
.act-save {
  background: var(--violet);
  color: #fff;
}
.act-cancel {
  background: #fff;
  color: var(--violet-dark);
}
.on-dark .act-save {
  border-color: #fff;
  background: #fff;
  color: var(--violet-dark);
}
.on-dark .act-cancel {
  border-color: #fff;
  background: transparent;
  color: #fff;
}
.on-dark .act:hover:not(:disabled) {
  background: rgb(255 255 255 / 85%);
  color: var(--violet-dark);
}
.on-dark .act:focus-visible {
  outline-color: #fff;
}
@media (min-width: 480px) {
  .section-actions {
    flex-direction: row;
  }
}
</style>

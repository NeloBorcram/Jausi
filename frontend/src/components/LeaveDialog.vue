<script setup lang="ts">
import { nextTick, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";

/**
 * Modal question "discard unsaved changes?" using the native dialog element,
 * which traps the focus and returns it to the page afterwards.
 * Source: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog
 */
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ stay: []; discard: [] }>();
const { t } = useI18n();
const titleId = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const stayButton = ref<HTMLButtonElement | null>(null);

watch(
  () => props.open,
  async (open) => {
    if (open) {
      dialog.value?.showModal();
      await nextTick();
      stayButton.value?.focus();
    } else {
      dialog.value?.close();
    }
  },
);
</script>

<template>
  <dialog
    ref="dialog"
    class="leave-dialog"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('stay')"
  >
    <h2 :id="titleId">{{ t("recipes.form.leaveTitle") }}</h2>
    <p>{{ t("recipes.form.leaveText") }}</p>
    <p class="leave-actions">
      <button ref="stayButton" type="button" @click="emit('stay')">
        {{ t("recipes.form.leaveStay") }}
      </button>
      <button type="button" @click="emit('discard')">
        {{ t("recipes.form.leaveDiscard") }}
      </button>
    </p>
  </dialog>
</template>

<style scoped>
.leave-dialog {
  max-width: min(32rem, calc(100vw - 2rem));
  padding: 1rem 1.25rem;
}
.leave-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
.leave-actions button {
  min-height: 44px;
}
</style>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import type { PantryItem } from "../../pantry/usePantry";
import { useQuickPicker } from "../../pantry/useQuickPicker";

const props = defineProps<{
  pantry: PantryItem[];
  blocked: boolean;
  canWrite: () => boolean;
  save: (ingredient: Ingredient) => Promise<boolean>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const title = ref<HTMLHeadingElement | null>(null);
const {
  selected,
  savedIds,
  query,
  all,
  loading,
  loadError,
  ready,
  saving,
  interrupted,
  options,
  load,
  close,
  confirmSelection,
  dispose,
} = useQuickPicker({
  pantry: () => props.pantry,
  blocked: () => props.blocked,
  canWrite: props.canWrite,
  save: props.save,
  onClose: () => {
    dialog.value?.close();
    emit("close");
  },
});

function toggleIngredient(id: number): void {
  if (saving.value || props.blocked || savedIds.value.includes(id)) return;
  selected.value = selected.value.includes(id)
    ? selected.value.filter((value) => value !== id)
    : [...selected.value, id];
}

onMounted(() => {
  dialog.value?.showModal();
  title.value?.focus();
  void load();
});
onBeforeUnmount(() => {
  dispose();
  dialog.value?.close();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="quick-pantry surface"
    :aria-labelledby="`${id}-title`"
    @cancel.prevent="close"
  >
    <h2 :id="`${id}-title`" ref="title" tabindex="-1">
      {{ t("quickPantry.title") }}
    </h2>
    <p>{{ t("quickPantry.intro") }}</p>
    <label :for="`${id}-search`">{{ t("quickPantry.search") }}</label>
    <input
      :id="`${id}-search`"
      v-model="query"
      type="search"
      maxlength="100"
      :disabled="saving"
    />
    <p v-if="blocked" role="status">{{ t("quickPantry.unavailable") }}</p>
    <p v-if="loading" role="status">{{ t("status.loading") }}</p>
    <template v-if="loadError">
      <p role="alert">{{ loadError }}</p>
      <button
        type="button"
        class="btn-secondary"
        :disabled="blocked"
        @click="load"
      >
        {{ t("status.retry") }}
      </button>
    </template>
    <template v-if="ready">
      <button
        type="button"
        class="btn-secondary quick-pantry__all"
        :aria-pressed="all"
        :disabled="saving"
        @click="all = !all"
      >
        {{ t("quickPantry.all") }}
      </button>
      <div
        class="quick-pantry__items"
        role="group"
        :aria-label="t('quickPantry.choices')"
      >
        <label
          v-for="ingredient in options"
          :key="ingredient.id"
          class="quick-pantry__choice"
          :class="{
            'quick-pantry__choice--selected':
              selected.includes(ingredient.id) ||
              savedIds.includes(ingredient.id),
          }"
        >
          <input
            type="checkbox"
            :checked="
              selected.includes(ingredient.id) ||
              savedIds.includes(ingredient.id)
            "
            :disabled="saving || blocked || savedIds.includes(ingredient.id)"
            @change="toggleIngredient(ingredient.id)"
          />
          <span>{{ ingredient.name }}</span>
        </label>
      </div>
      <p v-if="!options.length" role="status">{{ t("quickPantry.empty") }}</p>
    </template>
    <p v-if="interrupted" role="alert">{{ t("quickPantry.interrupted") }}</p>
    <p role="status">
      {{ t("quickPantry.selected", { count: selected.length }) }}
    </p>
    <div class="quick-pantry__actions">
      <button
        type="button"
        class="btn-secondary"
        :disabled="saving"
        @click="close"
      >
        {{ t("quickPantry.cancel") }}
      </button>
      <button
        type="button"
        class="btn-primary"
        :disabled="saving || blocked || !ready || !selected.length"
        @click="confirmSelection"
      >
        {{ t("quickPantry.confirm") }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.quick-pantry {
  position: fixed;
  inset-block-start: max(0.5rem, 3dvh);
  inset-block-end: auto;
  margin: 0 auto;
  width: min(32rem, calc(100vw - 1rem));
  max-width: calc(100vw - 1rem);
  max-height: calc(97dvh - 0.5rem);
  overflow: auto;
  overflow-wrap: anywhere;
  padding: var(--space-3);
  color: var(--text);
  background: var(--surface);
}
.quick-pantry h2 {
  margin-block: 0 var(--space-2);
}
.quick-pantry input[type="search"] {
  width: 100%;
  min-width: 0;
  min-height: 44px;
}
.quick-pantry__items {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  gap: var(--space-1);
  max-height: min(36vh, 18rem);
  overflow-y: auto;
  padding: 4px;
}
.quick-pantry__choice {
  display: flex;
  align-items: center;
  min-height: 44px;
  min-width: 0;
  gap: 8px;
  padding: 4px 8px;
  border: 1px solid currentColor;
  border-radius: 12px;
  overflow-wrap: anywhere;
}
.quick-pantry__choice--selected {
  background: var(--violet);
  color: #fff;
  border-color: var(--violet);
}
.quick-pantry__choice input {
  flex: none;
  width: 20px;
  height: 20px;
  min-height: 0;
  margin: 0;
  accent-color: var(--violet-dark);
}
.quick-pantry__all,
.quick-pantry__actions button {
  min-height: 44px;
}
.quick-pantry__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { alertText } from "../../i18n";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import {
  quickCandidates,
  saveQuickSelection,
} from "../../pantry/quickSelection";
import type { PantryItem } from "../../pantry/usePantry";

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
const catalog = ref<Ingredient[]>([]);
const selected = ref<number[]>([]);
const query = ref("");
const selectedNames = computed(() =>
  selected.value
    .map((id) => catalog.value.find((ingredient) => ingredient.id === id)?.name)
    .filter(Boolean)
    .join(", "),
);
const all = ref(false);
const loading = ref(false);
const loadError = ref("");
const ready = ref(false);
const saving = ref(false);
const interrupted = ref(false);
let disposed = false;
const options = computed(() =>
  quickCandidates(catalog.value, props.pantry, query.value, all.value),
);
const present = (ingredientId: number) =>
  props.pantry.some(
    (item) => item.ingredientId === ingredientId && !item.usedUp,
  );

async function load() {
  if (props.blocked || loading.value || saving.value) return;
  loading.value = true;
  ready.value = false;
  loadError.value = "";
  const result = await request("get", "/ingredients", {});
  if (disposed) return;
  loading.value = false;
  if (!result.ok) {
    loadError.value =
      alertText(
        result.kind === "offline"
          ? { kind: "offline" }
          : { kind: "error", error: result.error },
      ) ?? t("quickPantry.loadFailed");
    return;
  }
  catalog.value = result.data;
  ready.value = true;
}

function close() {
  if (saving.value) return;
  dialog.value?.close();
  emit("close");
}

async function confirmSelection() {
  if (
    saving.value ||
    !ready.value ||
    !props.canWrite() ||
    !selected.value.length
  )
    return;
  saving.value = true;
  interrupted.value = false;
  try {
    interrupted.value = !(await saveQuickSelection(
      selected.value,
      catalog.value,
      () => !disposed && props.canWrite(),
      present,
      props.save,
      (id) => (selected.value = selected.value.filter((value) => value !== id)),
    ));
  } catch {
    interrupted.value = true;
  } finally {
    saving.value = false;
  }
  if (!interrupted.value && !disposed) close();
}

onMounted(() => {
  dialog.value?.showModal();
  title.value?.focus();
  void load();
});
onBeforeUnmount(() => {
  disposed = true;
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
        >
          <input
            v-model="selected"
            type="checkbox"
            :value="ingredient.id"
            :disabled="saving || blocked"
          />
          <span>{{ ingredient.name }}</span>
        </label>
      </div>
      <p v-if="!options.length" role="status">{{ t("quickPantry.empty") }}</p>
    </template>
    <p v-if="interrupted" role="alert">{{ t("quickPantry.interrupted") }}</p>
    <p role="status">
      {{ t("quickPantry.selected", { count: selected.length })
      }}<span v-if="selectedNames">{{ ": " + selectedNames }}</span>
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
  width: min(32rem, calc(100vw - 1rem));
  max-width: calc(100vw - 1rem);
  max-height: calc(100dvh - 1rem);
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
.quick-pantry__choice input {
  flex: none;
  width: 20px;
  height: 20px;
  min-height: 0;
  margin: 0;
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

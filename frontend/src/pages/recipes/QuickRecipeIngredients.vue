<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onBeforeUnmount,
  ref,
  useId,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { captureSessionScope } from "../../account/sessionScope";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import AppIcon from "../../components/AppIcon.vue";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import type { PantryItem } from "../../pantry/usePantry";
import { quickRecipeOptions } from "../../recipes/quickRecipeOptions";

const props = defineProps<{ selectedIds: number[]; disabled?: boolean }>();
const emit = defineEmits<{ select: [ingredient: Ingredient] }>();
const { t, locale } = useI18n({ useScope: "global" });
const { state } = useSession();
const uid = useId();
const root = ref<HTMLElement | null>(null);
const catalog = ref<Ingredient[]>([]);
const pantry = ref<PantryItem[]>([]);
const loading = ref(false);
const failed = ref(false);
const loaded = ref(false);
const more = ref(false);
const options = computed(() =>
  quickRecipeOptions(catalog.value, pantry.value, props.selectedIds),
);
const groups = computed(() =>
  [
    { key: "pantry", ingredients: options.value.pantry },
    { key: "common", ingredients: options.value.common },
    ...(more.value
      ? [{ key: "other", ingredients: options.value.remaining }]
      : []),
  ].filter(({ ingredients }) => ingredients.length),
);
let generation = 0;

/** Names come from the catalog in the current locale. Never apply stale account data. */
async function load(): Promise<void> {
  const current = ++generation;
  const owns = captureSessionScope();
  catalog.value = [];
  pantry.value = [];
  loaded.value = false;
  loading.value = false;
  failed.value = false;
  more.value = false;
  if (props.disabled || state.value !== "signedIn") return;
  loading.value = true;
  const [ingredients, stock] = await Promise.all([
    request("get", "/ingredients", {}),
    request("get", "/pantry"),
  ]);
  if (current !== generation || !owns()) return;
  loading.value = false;
  if (!ingredients.ok) {
    failed.value = true;
    return;
  }
  catalog.value = ingredients.data;
  if (stock.ok) pantry.value = stock.data;
  loaded.value = true;
}

async function select(item: Ingredient) {
  if (
    props.disabled ||
    state.value !== "signedIn" ||
    props.selectedIds.includes(item.id)
  )
    return;
  const controls = Array.from(
    root.value?.querySelectorAll<HTMLButtonElement>(".quick-recipe__choice") ??
      [],
  );
  const index = controls.indexOf(document.activeElement as HTMLButtonElement);
  emit("select", item);
  if (index < 0) return;
  // Preserve keyboard focus while selected suggestions leave the picker.
  await nextTick();
  const remaining = root.value?.querySelectorAll<HTMLButtonElement>(
    ".quick-recipe__choice:not(:disabled)",
  );
  const next =
    remaining?.[Math.min(index, (remaining?.length ?? 0) - 1)] ??
    root.value?.querySelector<HTMLButtonElement>(
      ".quick-recipe__more:not(:disabled)",
    );
  if (next) next.focus();
  else root.value?.focus();
}

onMounted(load);
watch([locale, sessionRevision, state], load);
watch(
  () => props.disabled,
  (disabled) => {
    // When the form becomes available again (reconnect), retry a skipped initial load.
    if (!disabled && !loaded.value && !loading.value) void load();
  },
);
onBeforeUnmount(() => {
  generation++;
});
</script>

<template>
  <div
    v-if="loading || failed || loaded"
    ref="root"
    class="quick-recipe"
    role="group"
    tabindex="-1"
    :aria-labelledby="`${uid}-title`"
  >
    <h3 :id="`${uid}-title`">{{ t("quickIngredients.title") }}</h3>
    <p v-if="loading" role="status">{{ t("status.loading") }}</p>
    <template v-else-if="failed">
      <p role="status">{{ t("quickIngredients.unavailable") }}</p>
      <button
        type="button"
        class="btn-secondary"
        :disabled="disabled"
        @click="load"
      >
        {{ t("status.retry") }}
      </button>
    </template>
    <template v-else-if="loaded">
      <div
        v-for="group in groups"
        :key="group.key"
        class="quick-recipe__group"
        :class="{ 'quick-recipe__group--more': group.key === 'other' }"
        role="group"
        :aria-label="t(`quickIngredients.${group.key}`)"
      >
        <p>{{ t(`quickIngredients.${group.key}`) }}</p>
        <div class="quick-recipe__items">
          <button
            v-for="ingredient in group.ingredients"
            :key="ingredient.id"
            type="button"
            class="btn-secondary quick-recipe__choice"
            :aria-label="t('quickIngredients.add', { name: ingredient.name })"
            :disabled="disabled"
            @click="select(ingredient)"
          >
            <AppIcon name="plus" :size="16" /> {{ ingredient.name }}
          </button>
        </div>
      </div>
      <button
        v-if="options.remaining.length"
        type="button"
        class="btn-secondary quick-recipe__more"
        :aria-expanded="more"
        :disabled="disabled"
        @click="more = !more"
      >
        {{ t(more ? "quickIngredients.less" : "quickIngredients.more") }}
      </button>
      <p v-if="!groups.length && !options.remaining.length" role="status">
        {{ t("quickIngredients.empty") }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.quick-recipe {
  display: grid;
  gap: var(--space-2);
  margin-block: var(--space-3);
  min-width: 0;
}
.quick-recipe h3 {
  margin: 0;
  font-size: 1rem;
}
.quick-recipe p {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.9rem;
}
.quick-recipe__group {
  min-width: 0;
}
.quick-recipe__group--more .quick-recipe__items {
  max-height: 15rem;
  overflow: auto;
  padding: 4px;
}
.quick-recipe__items {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: 4px;
}
.quick-recipe__choice {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: 44px;
  margin: 0;
  padding: 6px 12px;
  border-radius: 999px;
  overflow-wrap: anywhere;
  max-width: 100%;
}
.quick-recipe__more {
  justify-self: start;
  margin: 0;
  min-height: 44px;
}
</style>

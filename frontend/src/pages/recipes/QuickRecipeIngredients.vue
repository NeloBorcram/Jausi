<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { captureSessionScope } from "../../account/sessionScope";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import AppIcon from "../../components/AppIcon.vue";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import type { PantryItem } from "../../pantry/usePantry";
import { quickRecipeOptions } from "../../recipes/quickRecipeOptions";

const props = defineProps<{
  selectedIds: number[];
  disabled?: boolean;
  maxReached?: boolean;
}>();
const emit = defineEmits<{
  select: [ingredient: Ingredient];
  remove: [id: number];
}>();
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
const options = computed(() => quickRecipeOptions(catalog.value, pantry.value));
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

function toggle(item: Ingredient) {
  if (props.disabled || state.value !== "signedIn") return;
  if (props.selectedIds.includes(item.id)) {
    emit("remove", item.id);
  } else if (!props.maxReached) {
    emit("select", item);
  }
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
            :aria-label="ingredient.name"
            :aria-pressed="selectedIds.includes(ingredient.id)"
            :disabled="
              disabled || (maxReached && !selectedIds.includes(ingredient.id))
            "
            @click="toggle(ingredient)"
          >
            <AppIcon
              :name="selectedIds.includes(ingredient.id) ? 'check' : 'plus'"
              :size="16"
              class="quick-recipe__choice-icon"
            />
            <span>{{ ingredient.name }}</span>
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
  grid-template-columns: minmax(0, 1fr);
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
  gap: var(--space-2);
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
  max-width: 100%;
  min-width: 0;
}
.quick-recipe__choice span {
  min-width: 0;
  overflow-wrap: anywhere;
  hyphens: auto;
}
.quick-recipe__choice-icon {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
}
.quick-recipe__choice[aria-pressed="true"] {
  background: var(--violet);
  color: #fff;
  border-color: var(--violet);
}
.quick-recipe__more {
  justify-self: start;
  margin: 0;
  min-height: 44px;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  hyphens: auto;
}
</style>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { captureSessionScope } from "../../account/sessionScope";
import { sessionRevision } from "../../account/useSession";
import { request, type ApiResult } from "../../api/client";
import type { components } from "../../api/schema";
import { writesBlocked } from "../../offline/offlineStatus";
import IngredientInput from "../../components/IngredientInput.vue";
import AppIcon from "../../components/AppIcon.vue";

type Item = components["schemas"]["PantryItem"];
const props = defineProps<{ householdId: number }>();
const emit = defineEmits<{ unavailable: [] }>();
const { t, locale } = useI18n();
const items = ref<Item[]>([]);
const busy = ref(false);
const loaded = ref(false);
const failure = ref(false);
const present = computed(() => items.value.filter((item) => !item.usedUp));
const usedUp = computed(() => items.value.filter((item) => item.usedUp));
let generation = 0;
let disposed = false;
let timer: ReturnType<typeof setInterval> | undefined;
function invalidate() {
  generation++;
  items.value = [];
  busy.value = false;
  loaded.value = false;
  failure.value = false;
}
async function run<T>(
  perform: () => Promise<ApiResult<T>>,
  apply: (data: T) => void,
): Promise<boolean> {
  if (busy.value || writesBlocked.value || disposed) return false;
  const scope = captureSessionScope();
  const runGeneration = generation;
  const current = () =>
    !disposed &&
    !writesBlocked.value &&
    scope() &&
    runGeneration === generation;
  busy.value = true;
  failure.value = false;
  try {
    const result = await perform();
    if (!current()) return false;
    if (!result.ok) {
      // Do not display a stale shared pantry after access or connectivity is lost.
      items.value = [];
      loaded.value = false;
      failure.value = true;
      if (result.kind === "error" && result.status === 404) emit("unavailable");
      return false;
    }
    apply(result.data);
    return true;
  } catch {
    if (current()) {
      items.value = [];
      loaded.value = false;
      failure.value = true;
    }
    return false;
  } finally {
    if (current()) busy.value = false;
  }
}
function load() {
  return run(
    () => request("get", "/household/pantry"),
    (data) => {
      items.value = data;
      loaded.value = true;
    },
  );
}
function applyItem(item: Item) {
  items.value = [
    ...items.value.filter((entry) => entry.ingredientId !== item.ingredientId),
    item,
  ].sort((a, b) => a.name.localeCompare(b.name, locale.value));
}
function add(ingredient: { id: number }) {
  return run(
    () =>
      request("put", "/household/pantry/{ingredientId}", {
        params: { ingredientId: ingredient.id },
      }),
    applyItem,
  );
}
function toggle(item: Item) {
  const params = { ingredientId: item.ingredientId };
  return run(
    () =>
      item.usedUp
        ? request("put", "/household/pantry/{ingredientId}", { params })
        : request("put", "/household/pantry/{ingredientId}/used-up", {
            params,
          }),
    applyItem,
  );
}
function remove(ingredientId: number) {
  return run(
    () =>
      request("delete", "/household/pantry/{ingredientId}", {
        params: { ingredientId },
      }),
    () => {
      items.value = items.value.filter(
        (item) => item.ingredientId !== ingredientId,
      );
    },
  );
}
watch(
  [() => props.householdId, sessionRevision, writesBlocked, locale],
  () => {
    invalidate();
    if (!writesBlocked.value) void load();
  },
  { flush: "sync" },
);
onMounted(() => {
  void load();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, 8000);
});
onScopeDispose(() => {
  disposed = true;
  clearInterval(timer);
  invalidate();
});
</script>

<template>
  <section
    class="shared-pantry surface"
    :aria-label="t('household.sharedPantry')"
  >
    <div class="shared-pantry-bar">
      <h2>{{ t("household.sharedPantry") }}</h2>
      <button
        type="button"
        class="btn-secondary"
        :disabled="busy || writesBlocked"
        @click="load"
      >
        {{ t("shopping.reload") }}
      </button>
    </div>
    <p>{{ t("household.sharedPantryHint") }}</p>
    <IngredientInput
      v-if="loaded && !writesBlocked"
      :placeholder="t('pantry.add')"
      :save="add"
    />
    <p v-if="failure" role="alert">{{ t("household.error") }}</p>
    <p v-else-if="!loaded && busy" role="status">{{ t("status.loading") }}</p>
    <p v-else-if="loaded && !items.length">{{ t("household.emptyPantry") }}</p>
    <ul class="shared-pantry-items" v-if="present.length">
      <li v-for="item in present" :key="item.ingredientId">
        <button
          type="button"
          role="checkbox"
          aria-checked="true"
          :aria-label="item.name"
          :disabled="busy"
          @click="toggle(item)"
        >
          <AppIcon name="check" :size="20" /> {{ item.name }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :disabled="busy"
          :aria-label="t('pantry.remove', { name: item.name })"
          @click="remove(item.ingredientId)"
        >
          <AppIcon name="trash" :size="18" />
        </button>
      </li>
    </ul>
    <details v-if="usedUp.length">
      <summary>
        {{ t("household.usedUpCount", { count: usedUp.length }) }}
      </summary>
      <ul class="shared-pantry-items">
        <li v-for="item in usedUp" :key="item.ingredientId">
          <button
            type="button"
            role="checkbox"
            aria-checked="false"
            :aria-label="item.name"
            :disabled="busy"
            @click="toggle(item)"
          >
            {{ item.name }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            :disabled="busy"
            :aria-label="t('pantry.remove', { name: item.name })"
            @click="remove(item.ingredientId)"
          >
            <AppIcon name="trash" :size="18" />
          </button>
        </li>
      </ul>
    </details>
  </section>
</template>
<style scoped>
.shared-pantry {
  padding: var(--space-3);
  display: grid;
  gap: var(--space-2);
}
.shared-pantry h2,
.shared-pantry p {
  margin: 0;
  overflow-wrap: anywhere;
}
.shared-pantry p {
  color: var(--text-muted);
}
.shared-pantry-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.shared-pantry-items {
  margin: 0;
  padding: 0;
  list-style: none;
}
.shared-pantry-items li {
  display: flex;
  align-items: center;
  border-top: 1px solid var(--border);
  gap: var(--space-2);
}
.shared-pantry-items li button:first-child {
  flex: 1;
  display: flex;
  gap: var(--space-2);
  align-items: center;
  text-align: left;
  background: transparent;
  color: var(--text);
  border: 0;
}
.shared-pantry button,
.shared-pantry summary {
  min-height: 44px;
  margin: 0;
}
.shared-pantry summary {
  cursor: pointer;
  align-content: center;
}
</style>

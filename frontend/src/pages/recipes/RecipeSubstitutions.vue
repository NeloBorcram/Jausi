<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { captureSessionScope } from "../../account/sessionScope";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../../account/useSession";
import { request } from "../../api/client";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import type { Recipe } from "../../recipes/types";
import {
  substitutionsFor,
  buildVariantDraft,
  reviewIngredients,
  suggestedSelections,
  type SubstitutionChoices,
  type SubstitutionMode,
} from "../../recipes/recipeSubstitutions";
import {
  discardVariantDraft,
  stageVariantDraft,
} from "../../recipes/variantDraftHandoff";
import AppIcon from "../../components/AppIcon.vue";

const props = defineProps<{
  recipe: Recipe;
  disabled: boolean;
  allowPreview?: boolean;
}>();
const emit = defineEmits<{ preview: [ingredients: Recipe["ingredients"]] }>();
const { t, locale } = useI18n();
const router = useRouter();
const account = useSession();
const uid = useId();
const mode = ref<SubstitutionMode>("plant");
const open = ref(false);
const loading = ref(false);
const failed = ref(false);
const loaded = ref(false);
const continuing = ref(false);
const catalog = ref<Ingredient[]>([]);
const choices = ref<SubstitutionChoices>({});
const rows = computed(() =>
  substitutionsFor(props.recipe, mode.value, catalog.value),
);
const manualReview = computed(() =>
  reviewIngredients(props.recipe, mode.value),
);
const draft = computed(() =>
  buildVariantDraft(
    props.recipe,
    mode.value,
    choices.value,
    catalog.value,
    t("recipes.substitutions.suffix"),
  ),
);
const count = computed(
  () => Object.values(choices.value).filter((value) => value > 0).length,
);
const available = computed(
  () =>
    !props.disabled &&
    account.state.value === "signedIn" &&
    validAccountId(account.accountId.value),
);
let generation = 0;
async function load(): Promise<void> {
  const run = ++generation;
  const session = captureSessionScope();
  loaded.value = false;
  failed.value = false;
  catalog.value = [];
  choices.value = {};
  if (!available.value || !open.value) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const result = await request("get", "/ingredients", {});
    if (run !== generation || !session() || !available.value) return;
    if (result.ok) {
      catalog.value = result.data;
      loaded.value = true;
    } else failed.value = true;
  } catch {
    if (run === generation && session()) failed.value = true;
  } finally {
    if (run === generation && session()) loading.value = false;
  }
}
function toggle(): void {
  if (!available.value) return;
  open.value = !open.value;
  if (open.value) void load();
  else {
    generation++;
    choices.value = {};
    catalog.value = [];
    loaded.value = false;
    loading.value = false;
  }
}
watch(mode, () => {
  choices.value = {};
});
watch(
  [available, sessionRevision, account.accountId],
  () => {
    open.value = false;
    generation++;
    choices.value = {};
    catalog.value = [];
    loaded.value = false;
    loading.value = false;
  },
  { flush: "sync" },
);
watch([() => props.recipe, locale], () => {
  if (open.value) void load();
});
onBeforeUnmount(() => {
  generation++;
});

function choose(source: number, event: Event): void {
  const target = Number((event.target as HTMLSelectElement).value);
  if (
    target === 0 ||
    rows.value
      .find((row) => row.source.ingredientId === source)
      ?.options.some((option) => option.id === target)
  )
    choices.value[source] = target;
}
function applySuggested(): void {
  choices.value = suggestedSelections(props.recipe, rows.value);
}
function quantityNeedsEdit(source: number): boolean {
  const target = choices.value[source];
  return (
    rows.value
      .find((row) => row.source.ingredientId === source)
      ?.options.find((option) => option.id === target)?.keepQuantity === false
  );
}
function applyForMeal(): void {
  if (
    !available.value ||
    !loaded.value ||
    !props.allowPreview ||
    !count.value ||
    !draft.value.ok
  )
    return;
  // Only the chosen ingredients travel to the temporary plan. Neither recipe is saved.
  emit(
    "preview",
    draft.value.draft.ingredients.map((line) => ({
      ...line,
      quantity: line.quantity || null,
    })),
  );
  open.value = false;
}

async function continueToCopy(): Promise<void> {
  if (!available.value || !loaded.value || continuing.value || !draft.value.ok)
    return;
  if (!stageVariantDraft(draft.value.draft)) return;
  continuing.value = true;
  try {
    // Only the static marker travels through the router; the private contents stay in memory.
    const navigationFailure = await router.push({
      name: "recipe-create",
      query: { variant: "copy" },
    });
    if (navigationFailure) discardVariantDraft();
  } catch {
    discardVariantDraft();
    failed.value = true;
  } finally {
    continuing.value = false;
  }
}
</script>

<template>
  <section v-if="available" class="recipe-substitutions surface">
    <button
      class="btn-secondary substitutions-open"
      type="button"
      :aria-expanded="open"
      :aria-controls="uid + '-substitutions'"
      @click="toggle"
    >
      <AppIcon name="basket" />
      <span>{{ t("recipes.substitutions.open") }}</span>
    </button>
    <div v-if="open" :id="uid + '-substitutions'" class="substitutions-body">
      <h2>{{ t("recipes.substitutions.title") }}</h2>
      <p>{{ t("recipes.substitutions.hint") }}</p>
      <label class="mode-label">
        {{ t("recipes.substitutions.mode") }}
        <select v-model="mode" :disabled="loading || continuing">
          <option value="vegetarian">
            {{ t("recipes.substitutions.vegetarian") }}
          </option>
          <option value="plant">{{ t("recipes.substitutions.plant") }}</option>
        </select>
      </label>
      <p v-if="loading" role="status">{{ t("status.loading") }}</p>
      <template v-else-if="failed">
        <p role="alert">{{ t("recipes.substitutions.unavailable") }}</p>
        <button class="btn-secondary" type="button" @click="load">
          {{ t("status.retry") }}
        </button>
      </template>
      <template v-else-if="loaded">
        <div v-if="rows.length" class="substitutions-actions">
          <button
            type="button"
            class="btn-secondary"
            :disabled="continuing"
            @click="applySuggested"
          >
            {{ t("recipes.substitutions.useSuggested") }}
          </button>
          <button
            type="button"
            class="btn-secondary"
            :disabled="continuing || !count"
            @click="choices = {}"
          >
            {{ t("recipes.substitutions.clear") }}
          </button>
        </div>
        <p v-else>{{ t("recipes.substitutions.noSuggestions") }}</p>
        <div
          v-for="row in rows"
          :key="row.source.ingredientId"
          class="substitution-row"
        >
          <label>
            <strong>{{ row.source.name }}</strong>
            <small v-if="row.source.quantity">{{ row.source.quantity }}</small>
            <select
              :value="choices[row.source.ingredientId] ?? 0"
              :disabled="continuing"
              @change="choose(row.source.ingredientId, $event)"
            >
              <option :value="0">{{ t("recipes.substitutions.keep") }}</option>
              <option
                v-for="option in row.options"
                :key="option.id"
                :value="option.id"
              >
                {{ option.name }}
              </option>
            </select>
          </label>
          <small v-if="quantityNeedsEdit(row.source.ingredientId)">{{
            t("recipes.substitutions.quantityBlank")
          }}</small>
        </div>
        <p v-if="manualReview.length" class="manual-review">
          {{
            t("recipes.substitutions.manual", {
              names: manualReview.map((row) => row.name).join(", "),
            })
          }}
        </p>
        <p v-if="!draft.ok" role="alert">
          {{
            t(
              draft.error === "duplicate"
                ? "recipes.substitutions.duplicate"
                : "recipes.substitutions.unavailable",
            )
          }}
        </p>
        <p v-if="count" role="status">
          {{ t("recipes.substitutions.selected", { count }) }}
        </p>
        <template v-if="allowPreview">
          <p>{{ t("recipes.meal.alternativeReview") }}</p>
          <button
            type="button"
            :disabled="!draft.ok || continuing || !count"
            @click="applyForMeal"
          >
            {{ t("recipes.meal.useAlternatives") }}
          </button>
        </template>
        <button
          type="button"
          class="btn-secondary"
          :disabled="!draft.ok || continuing"
          @click="continueToCopy"
        >
          {{ t("recipes.substitutions.copy") }}
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.recipe-substitutions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  padding: var(--space-2);
  gap: var(--space-2);
}
.substitutions-open {
  justify-self: start;
  display: inline-flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}
.substitutions-open :deep(svg) {
  flex: none;
}
.substitutions-open span {
  min-width: 0;
  hyphens: auto;
  overflow-wrap: anywhere;
}
.substitutions-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  padding: var(--space-1);
}
.substitutions-body h2,
.substitutions-body p {
  margin: 0;
  overflow-wrap: anywhere;
}
.substitutions-body h2 {
  font-size: 1.125rem;
}
.substitutions-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.mode-label,
.substitution-row label {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.substitution-row {
  border-top: 1px solid var(--border);
  padding-block: var(--space-2);
}
.substitution-row select {
  width: 100%;
}
.substitution-row small,
.manual-review {
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
</style>

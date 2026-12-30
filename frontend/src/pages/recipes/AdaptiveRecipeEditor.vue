<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { Recipe, RecipeInput } from "../../recipes/types";
import type { SaveResult } from "../../recipes/useSectionSave";
import { splitSteps } from "../../recipes/steps";
import type {
  CookingContent,
  StepDetail,
  Variant,
  VariantKind,
} from "../../recipes/adaptiveCooking";
import IngredientInput from "../../components/IngredientInput.vue";
import type { Ingredient } from "../../components/useIngredientSuggestions";
import { alertText } from "../../i18n";

const props = defineProps<{
  recipe: Recipe;
  saving: boolean;
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
}>();
const emit = defineEmits<{ dirty: [value: boolean] }>();
const { t } = useI18n();
const clone = (content?: CookingContent | null) =>
  JSON.parse(JSON.stringify(content ?? {})) as CookingContent;
const draft = ref<CookingContent>(clone(props.recipe.cooking));
const kind = ref<VariantKind>("original");
const index = ref(0);
const error = ref("");
const dirty = computed(
  () =>
    JSON.stringify(draft.value) !== JSON.stringify(props.recipe.cooking ?? {}),
);
watch(dirty, (value) => emit("dirty", value));
watch(
  () => props.recipe,
  () => {
    if (!dirty.value) draft.value = clone(props.recipe.cooking);
  },
);
const variant = computed(() =>
  draft.value.variants?.find((v) => v.kind === kind.value),
);
const steps = computed(
  () => variant.value?.steps ?? splitSteps(props.recipe.instructions),
);
watch(kind, () => {
  index.value = 0;
});
const list = computed(() =>
  kind.value === "original"
    ? draft.value.stepDetails
    : variant.value?.stepDetails,
);
const selected = computed(() =>
  list.value?.find((d) => d.stepIndex === index.value),
);
function detail(): StepDetail {
  let d = selected.value;
  if (d) return d;
  d = { stepIndex: index.value };
  if (variant.value) {
    variant.value.stepDetails ??= [];
    variant.value.stepDetails.push(d);
  } else {
    draft.value.stepDetails ??= [];
    draft.value.stepDetails.push(d);
  }
  return list.value?.find((item) => item.stepIndex === index.value) ?? d;
}
function setText(
  field: "details" | "beginner" | "readyWhen" | "commonMistakes",
  event: Event,
) {
  const value = (event.target as HTMLTextAreaElement).value;
  if (value.trim()) detail()[field] = value;
  else if (selected.value) delete selected.value[field];
}
function setDuration(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  if (value) detail().durationMinutes = Number(value);
  else if (selected.value) delete selected.value.durationMinutes;
}
function setHeat(event: Event) {
  const value = (event.target as HTMLSelectElement).value as StepDetail["heat"];
  if (value) detail().heat = value;
  else if (selected.value) delete selected.value.heat;
}
function variantLabel(value: Variant["kind"]) {
  return value === "vegan"
    ? t("adaptiveCooking.vegan")
    : t("adaptiveCooking.vegetarian");
}
const fieldLabels = computed(() => ({
  details: t("adaptiveCooking.details"),
  beginner: t("adaptiveCooking.beginner"),
  readyWhen: t("adaptiveCooking.readyWhen"),
  commonMistakes: t("adaptiveCooking.commonMistakes"),
}));
const heatLabels = computed(() => ({
  low: t("adaptiveCooking.heatValues.low"),
  medium: t("adaptiveCooking.heatValues.medium"),
  "medium-high": t("adaptiveCooking.heatValues.medium-high"),
  high: t("adaptiveCooking.heatValues.high"),
}));
function hasVariant(value: Variant["kind"]) {
  return !!draft.value.variants?.some((v) => v.kind === value);
}
function refuseIngredient(item: Ingredient) {
  return variant.value?.ingredients.some((i) => i.ingredientId === item.id)
    ? t("adaptiveCooking.alreadyAdded")
    : undefined;
}
function addVariant(value: Variant["kind"]) {
  if (draft.value.variants?.some((v) => v.kind === value)) {
    kind.value = value;
    return;
  }
  draft.value.variants ??= [];
  draft.value.variants.push({
    kind: value,
    ingredients: props.recipe.ingredients.map((i) => ({ ...i })),
    steps: splitSteps(props.recipe.instructions),
    servings: props.recipe.servings,
    preparationMinutes: props.recipe.preparationMinutes,
  });
  kind.value = value;
}
function removeVariant() {
  draft.value.variants = draft.value.variants?.filter(
    (v) => v.kind !== kind.value,
  );
  kind.value = "original";
}
function changeSteps(e: Event) {
  if (!variant.value) return;
  const next = splitSteps((e.target as HTMLTextAreaElement).value);
  if (next.join("\n") !== variant.value.steps.join("\n")) {
    variant.value.steps = next;
    variant.value.stepDetails = undefined;
    index.value = 0;
  }
}
function addIngredient(ingredient: Ingredient) {
  if (
    !variant.value ||
    variant.value.ingredients.length >= 50 ||
    variant.value.ingredients.some((i) => i.ingredientId === ingredient.id)
  )
    return;
  variant.value.ingredients.push({
    ingredientId: ingredient.id,
    name: ingredient.name,
    quantity: null,
  });
}
function cancel() {
  draft.value = clone(props.recipe.cooking);
  kind.value = "original";
  error.value = "";
  emit("dirty", false);
}
async function saveChanges() {
  error.value = "";
  const data = clone(draft.value);
  for (const variant of data.variants ?? []) {
    if (!variant.servings) variant.servings = null;
    if (!variant.preparationMinutes) variant.preparationMinutes = null;
  }
  const result = await props.save({ cooking: data });
  if (result.kind === "saved") {
    draft.value = clone(result.recipe.cooking);
    emit("dirty", false);
  } else
    error.value =
      result.kind === "failed"
        ? (alertText(result.failure) ?? t("recipeIntegration.failed"))
        : t("recipeIntegration.failed");
}
</script>
<template>
  <details class="surface adaptive-editor">
    <summary>{{ t("adaptiveCooking.editor") }}</summary>
    <div class="adaptive-editor__body">
      <p>{{ t("adaptiveCooking.editorHelp") }}</p>
      <label for="adaptive-edit-kind">{{ t("adaptiveCooking.variant") }}</label>
      <select id="adaptive-edit-kind" v-model="kind">
        <option value="original">{{ t("adaptiveCooking.original") }}</option>
        <option
          v-for="item in draft.variants ?? []"
          :key="item.kind"
          :value="item.kind"
        >
          {{ variantLabel(item.kind) }}
        </option>
      </select>
      <div class="adaptive-editor__actions">
        <button
          v-for="choice in ['vegetarian', 'vegan'] as const"
          :key="choice"
          type="button"
          class="btn-secondary"
          :disabled="saving || hasVariant(choice)"
          @click="addVariant(choice)"
        >
          {{
            t("adaptiveCooking.addVariant", {
              name: variantLabel(choice),
            })
          }}
        </button>
      </div>
      <template v-if="variant">
        <p>{{ t("adaptiveCooking.unverified") }}</p>
        <label>{{ t("recipes.form.ingredients") }}</label>
        <div
          v-for="(line, at) in variant.ingredients"
          :key="line.ingredientId"
          class="adaptive-editor__ingredient"
        >
          <span>{{ line.name }}</span>
          <input
            v-model="line.quantity"
            :aria-label="line.name"
            maxlength="50"
          />
          <button
            type="button"
            class="btn-secondary"
            @click="variant.ingredients.splice(at, 1)"
          >
            {{ t("adaptiveCooking.remove") }}
          </button>
        </div>
        <IngredientInput :refusal="refuseIngredient" @select="addIngredient" />
        <label for="adaptive-servings">{{
          t("adaptiveCooking.servings")
        }}</label>
        <input
          id="adaptive-servings"
          v-model.number="variant.servings"
          type="number"
          min="1"
          max="99"
        />
        <label for="adaptive-prep">{{
          t("adaptiveCooking.preparationMinutes")
        }}</label>
        <input
          id="adaptive-prep"
          v-model.number="variant.preparationMinutes"
          type="number"
          min="1"
          max="1440"
        />
        <label for="adaptive-steps">{{ t("adaptiveCooking.steps") }}</label>
        <textarea
          id="adaptive-steps"
          :value="variant.steps.join('\n')"
          rows="5"
          maxlength="10000"
          @change="changeSteps"
        />
        <p>{{ t("adaptiveCooking.stepEditWarning") }}</p>
        <button type="button" class="btn-secondary" @click="removeVariant">
          {{ t("adaptiveCooking.removeVariant") }}
        </button>
      </template>
      <template v-if="steps.length">
        <label for="adaptive-step-index">{{
          t("adaptiveCooking.steps")
        }}</label>
        <select id="adaptive-step-index" v-model.number="index">
          <option v-for="(step, at) in steps" :key="at" :value="at">
            {{ `${at + 1}. ${step}` }}
          </option>
        </select>
        <label
          v-for="field in [
            'details',
            'beginner',
            'readyWhen',
            'commonMistakes',
          ] as const"
          :key="field"
        >
          {{ fieldLabels[field] }}
          <textarea
            :value="selected?.[field] ?? ''"
            rows="2"
            maxlength="2000"
            @input="setText(field, $event)"
          />
        </label>
        <label
          >{{ t("adaptiveCooking.timerMinutes") }}
          <input
            type="number"
            min="1"
            max="180"
            :value="selected?.durationMinutes ?? ''"
            @input="setDuration"
          />
        </label>
        <label
          >{{ t("adaptiveCooking.heatLabel") }}
          <select :value="selected?.heat ?? ''" @change="setHeat">
            <option value="">{{ t("adaptiveCooking.unset") }}</option>
            <option
              v-for="heat in ['low', 'medium', 'medium-high', 'high'] as const"
              :key="heat"
              :value="heat"
            >
              {{ heatLabels[heat] }}
            </option>
          </select>
        </label>
      </template>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="adaptive-editor__actions">
        <button
          type="button"
          class="btn-secondary"
          :disabled="!dirty || saving"
          @click="cancel"
        >
          {{ t("adaptiveCooking.cancel") }}
        </button>
        <button
          type="button"
          class="btn-primary"
          :disabled="!dirty || saving"
          @click="saveChanges"
        >
          {{ t("adaptiveCooking.save") }}
        </button>
      </div>
    </div>
  </details>
</template>
<style scoped>
.adaptive-editor {
  padding: var(--space-3);
}
summary {
  font-weight: 700;
  cursor: pointer;
  padding-block: 8px;
}
.adaptive-editor__body {
  display: grid;
  gap: var(--space-2);
}
.adaptive-editor__body label {
  display: grid;
  gap: 4px;
}
.adaptive-editor__ingredient,
.adaptive-editor__actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
  align-items: center;
}
.adaptive-editor__ingredient input {
  min-width: 5rem;
  flex: 1;
  max-width: 9rem;
}
</style>

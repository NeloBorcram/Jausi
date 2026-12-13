<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { FieldError } from "../../api/client";
import { alertText, fieldErrorText } from "../../i18n";
import type { Failure } from "../../recipes/failure";
import type { Recipe, RecipeInput } from "../../recipes/types";
import type { SaveResult } from "../../recipes/useSectionSave";
import SectionActions from "./SectionActions.vue";

/**
 * Head card of the recipe page (#241): name, status and the chips for servings and time;
 * edited in place (name, servings 1-99, minutes 1-1440, the last two optional).
 */
const props = defineProps<{
  recipe: Recipe;
  figure: string;
  /** Status pill ("all there" / "n missing") only when the matching delivered a count. */
  hasStatus: boolean;
  allPresent: boolean;
  missingCount: number;
  editing: boolean;
  /** false without a connection: no edit button. */
  canEdit: boolean;
  saving: boolean;
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
}>();
const emit = defineEmits<{
  edit: [];
  close: [];
  saved: [];
  dirty: [dirty: boolean];
}>();
const { t } = useI18n();

const MAX_SERVINGS = 99;

const name = ref("");
const servings = ref<number | "">("");
const minutes = ref<number | "">("");
const errors = ref<FieldError[]>([]);
const failure = ref<Failure | null>(null);
const nameField = ref<HTMLInputElement | null>(null);
const editButton = ref<HTMLButtonElement | null>(null);

function orNull(value: number | ""): number | null {
  return value === "" ? null : value;
}

watch(
  () => props.editing,
  async (editing) => {
    if (!editing) return;
    name.value = props.recipe.name;
    servings.value = props.recipe.servings ?? "";
    minutes.value = props.recipe.preparationMinutes ?? "";
    errors.value = [];
    failure.value = null;
    await nextTick();
    nameField.value?.focus();
  },
  { immediate: true },
);

const dirty = computed(
  () =>
    props.editing &&
    (name.value !== props.recipe.name ||
      orNull(servings.value) !== props.recipe.servings ||
      orNull(minutes.value) !== props.recipe.preparationMinutes),
);
watch(dirty, (value) => emit("dirty", value));

function errorFor(field: string): string | undefined {
  const error = errors.value.find((e) => e.field === field);
  return error ? fieldErrorText(error) : undefined;
}
function invalid(field: string): "true" | undefined {
  return errorFor(field) ? "true" : undefined;
}
/** Errors of fields this card has no input for, e.g. a refused ingredient list. */
const otherErrors = computed(() =>
  errors.value.filter(
    (e) => !["name", "servings", "preparationMinutes"].includes(e.field),
  ),
);

function step(delta: number): void {
  const current = servings.value === "" ? 0 : servings.value;
  servings.value = Math.min(MAX_SERVINGS, Math.max(1, current + delta));
}

async function submit(): Promise<void> {
  errors.value = [];
  failure.value = null;
  const result = await props.save({
    name: name.value,
    servings: orNull(servings.value),
    preparationMinutes: orNull(minutes.value),
  });
  if (result.kind === "saved") {
    emit("saved");
    emit("close");
  } else if (result.kind === "fields") errors.value = result.errors;
  else if (result.kind === "failed") failure.value = result.failure;
}

defineExpose({ focusEdit: () => editButton.value?.focus() });
</script>

<template>
  <header
    class="recipe-head"
    :class="{ 'recipe-head-editing': editing }"
    data-testid="recipe-head"
  >
    <div class="recipe-figure">
      <img :src="figure" alt="" width="58" height="58" />
    </div>
    <form v-if="editing" novalidate @submit.prevent="submit()">
      <h1>{{ t("recipes.detail.editHead") }}</h1>
      <label for="head-name">{{ t("recipes.form.name") }}</label>
      <input
        id="head-name"
        ref="nameField"
        v-model="name"
        type="text"
        maxlength="100"
        :aria-invalid="invalid('name')"
        :aria-describedby="errorFor('name') ? 'head-name-error' : undefined"
      />
      <p v-if="errorFor('name')" id="head-name-error" role="alert" class="err">
        {{ errorFor("name") }}
      </p>
      <div class="head-numbers">
        <div class="head-field">
          <label for="head-servings">{{ t("recipes.detail.servings") }}</label>
          <div class="stepper">
            <button
              type="button"
              class="round"
              :aria-label="t('recipes.detail.servingsLess')"
              @click="step(-1)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M6 12h12" />
              </svg>
            </button>
            <input
              id="head-servings"
              v-model.number="servings"
              type="number"
              inputmode="numeric"
              min="1"
              :max="MAX_SERVINGS"
              class="num servings"
              :aria-invalid="invalid('servings')"
              :aria-describedby="
                errorFor('servings') ? 'head-servings-error' : undefined
              "
            />
            <button
              type="button"
              class="round"
              :aria-label="t('recipes.detail.servingsMore')"
              @click="step(1)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M6 12h12M12 6v12" />
              </svg>
            </button>
          </div>
        </div>
        <div class="head-field">
          <label for="head-minutes">{{ t("recipes.detail.minutes") }}</label>
          <div class="stepper">
            <input
              id="head-minutes"
              v-model.number="minutes"
              type="number"
              inputmode="numeric"
              min="1"
              max="1440"
              class="num minutes"
              :aria-invalid="invalid('preparationMinutes')"
              :aria-describedby="
                errorFor('preparationMinutes')
                  ? 'head-minutes-error'
                  : undefined
              "
            />
            <span aria-hidden="true" class="unit">{{
              t("recipes.detail.minutesUnit")
            }}</span>
          </div>
        </div>
      </div>
      <p
        v-if="errorFor('servings')"
        id="head-servings-error"
        role="alert"
        class="err"
      >
        {{ errorFor("servings") }}
      </p>
      <p
        v-if="errorFor('preparationMinutes')"
        id="head-minutes-error"
        role="alert"
        class="err"
      >
        {{ errorFor("preparationMinutes") }}
      </p>
      <p
        v-for="error in otherErrors"
        :key="error.field"
        role="alert"
        class="err"
      >
        {{ fieldErrorText(error) }}
      </p>
      <p v-if="alertText(failure, 'save')" role="alert" class="err">
        {{ alertText(failure, "save") }}
      </p>
      <SectionActions :saving="saving" on-dark @cancel="emit('close')" />
    </form>
    <template v-else>
      <h1>{{ recipe.name }}</h1>
      <div class="head-row">
        <span
          v-if="hasStatus"
          class="head-pill"
          :class="{ 'head-pill-ok': allPresent }"
        >
          {{
            allPresent
              ? t("recipes.detail.headAllPresent")
              : t("recipes.detail.headMissing", { count: missingCount })
          }}
        </span>
        <span v-if="recipe.servings" class="head-chip">{{
          t("recipes.detail.servingsChip", recipe.servings)
        }}</span>
        <span v-if="recipe.preparationMinutes" class="head-chip">{{
          t("recipes.detail.minutesChip", { count: recipe.preparationMinutes })
        }}</span>
        <button
          v-if="canEdit"
          ref="editButton"
          type="button"
          class="head-edit"
          :aria-label="t('recipes.detail.editHead')"
          @click="emit('edit')"
        >
          {{ t("recipes.detail.edit") }}
        </button>
      </div>
    </template>
  </header>
</template>

<style scoped>
/* Head card (#241): violet gradient, figure in a medallion at the top right. */
.recipe-head {
  container-type: inline-size;
  position: relative;
  margin: 30px 0 var(--space-3);
  padding: 18px var(--space-3) var(--space-3);
  border-radius: 16px;
  background: linear-gradient(135deg, var(--violet), var(--violet-light));
  color: #fff;
  box-shadow: 0 10px 28px rgb(74 50 112 / 35%);
}
.recipe-head-editing {
  outline: 2px solid #fff;
  outline-offset: -6px;
}
.recipe-head h1 {
  margin: 0 72px 0 0;
  color: #fff;
  font-size: 1.5rem;
  overflow-wrap: anywhere;
}
.recipe-head-editing h1 {
  margin-bottom: var(--space-2);
  font-size: 1.25rem;
}
.recipe-figure {
  position: absolute;
  top: -26px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  overflow: hidden;
  border: 4px solid #fff;
  border-radius: 50%;
  background: var(--medallion-bg);
  box-shadow: 0 4px 12px rgb(48 33 61 / 30%);
}
.recipe-figure img {
  width: 58px;
  height: 58px;
  object-fit: contain;
}
.head-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: 12px;
}
.head-pill,
.head-chip {
  padding: 2px 12px;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 700;
}
.head-pill {
  background: var(--missing-pill-bg);
  color: var(--missing-text);
}
.head-pill-ok {
  background: var(--ok-pill-bg);
  color: var(--ok-text);
}
.head-chip {
  border: 1px solid rgb(255 255 255 / 40%);
  background: rgb(255 255 255 / 14%);
  color: #fff;
}
.head-edit {
  max-width: 100%;
  min-height: 44px;
  margin: 0 0 0 auto;
  padding: 0 var(--space-3);
  border: 1.5px solid #fff;
  background: transparent;
  color: #fff;
  font-weight: 700;
}
.head-edit:hover:not(:disabled) {
  background: rgb(255 255 255 / 85%);
  color: var(--violet-dark);
}
.head-edit:focus-visible {
  outline-color: #fff;
}
/* Edit form */
label {
  margin: var(--space-2) 0 var(--space-1);
  color: #fff;
  font-size: 0.9375rem;
}
.head-numbers {
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
  align-items: flex-end;
}
.stepper {
  display: flex;
  align-items: center;
  gap: 6px;
}
.round {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  min-height: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #fff;
  color: var(--violet-dark);
}
.round svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2.5;
  stroke-linecap: round;
}
/* "input:not(...)" of the global style is more specific than a single class. */
.stepper .num {
  flex: none;
  padding-inline: 4px;
  font-size: 1.125rem;
  font-weight: 700;
  text-align: center;
  appearance: textfield;
}
.stepper .num::-webkit-inner-spin-button,
.stepper .num::-webkit-outer-spin-button {
  margin: 0;
  appearance: none;
}
.stepper .servings {
  width: 48px;
}
.stepper .minutes {
  width: 72px;
}
.unit {
  font-weight: 700;
}
.err {
  margin: var(--space-2) 0 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: #fff;
}
/* Large text on a narrow card (em of the card's own text size): smaller title, below the figure. */
@container (max-width: 12em) {
  .head-edit {
    padding: 0 10px;
    font-size: 0.875rem;
    white-space: nowrap;
  }
  .recipe-head h1 {
    margin: 32px 0 0;
    font-size: 1rem;
    overflow-wrap: break-word;
    hyphens: manual;
  }
}
</style>

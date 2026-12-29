<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onScopeDispose,
  ref,
  useId,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { sessionRevision, useSession } from "../../account/useSession";
import { request } from "../../api/client";
import {
  isCopyMode,
  starterCopyInput,
  starterCopyScope,
} from "../../recipes/starterCopy";
import type { Recipe } from "../../recipes/types";
import {
  starterRecipe,
  starterCatalogMessages,
} from "../../recipes/starterCatalog";
import { splitSteps } from "../../recipes/steps";
import HeroCard from "../../components/HeroCard.vue";
import AppIcon from "../../components/AppIcon.vue";
import RecipeThumbnail from "./RecipeThumbnail.vue";
import StarterVariantComparison from "./StarterVariantComparison.vue";
import { starterForCooking } from "../../recipes/cookingRecipe";
import { projectServings } from "../../recipes/servingProjection";
import CookingMode from "./CookingMode.vue";
import ServingPicker from "./ServingPicker.vue";
import RecipeShoppingAction from "../shopping/RecipeShoppingAction.vue";

const props = defineProps<{
  recipe: NonNullable<ReturnType<typeof starterRecipe>>;
  pantryIds?: ReadonlySet<number> | null;
  variantsEnabled: boolean;
  mealEnabled: boolean;
  canCopy: boolean;
}>();
const { t, locale } = useI18n();
const router = useRouter();
const session = useSession();
const chosenId = ref(props.recipe.id);
const messages = computed(() => starterCatalogMessages(locale.value));
const source = computed(() => {
  if (
    props.variantsEnabled &&
    props.recipe.variants.some(({ id }) => chosenId.value === id)
  ) {
    return starterRecipe(chosenId.value, locale.value) ?? props.recipe;
  }
  return props.recipe;
});
const servings = ref(source.value.servings);
const personal = ref<Recipe | null>(null);
const baseRecipe = computed(
  () => personal.value ?? starterForCooking(source.value),
);
const originalServings = computed(() => baseRecipe.value.servings);
const copyBusy = ref(false);
const actionBusy = ref(false);
const message = ref<"saved" | "failed" | "preferenceFailed" | "">("");
const question = ref(false);
const questionId = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const saveOnceButton = ref<HTMLButtonElement | null>(null);
type Choice = "once" | "always" | "skip" | "never" | "cancel";
let answer: ((choice: Choice) => void) | null = null;
let generation = 0;
let loaded = false;
let lookup: Promise<boolean> | null = null;
let disposed = false;
let questionTrigger: HTMLElement | null = null;

function finishQuestion(choice: Choice): void {
  const resolve = answer;
  answer = null;
  question.value = false;
  resolve?.(choice);
}
function ask(): Promise<Choice> {
  return new Promise((resolve) => {
    answer = resolve;
    questionTrigger = document.activeElement as HTMLElement | null;
    question.value = true;
  });
}
watch(question, async (open) => {
  if (open) {
    await nextTick();
    if (!question.value) return;
    dialog.value?.showModal();
    saveOnceButton.value?.focus();
  } else {
    dialog.value?.close();
    await nextTick();
    questionTrigger?.focus();
    questionTrigger = null;
  }
});

function adopt(recipe: Recipe): void {
  // Retain a selected portion count. A first lookup of an existing edited recipe
  // otherwise uses that recipe's own default servings.
  if (
    !personal.value &&
    servings.value === source.value.servings &&
    recipe.servings !== null
  )
    servings.value = recipe.servings;
  personal.value = recipe;
}

async function refreshCopy(): Promise<boolean> {
  const run = generation;
  const key = source.value.id;
  const scope = starterCopyScope();
  if (!props.canCopy || !scope.current()) return false;
  const result = await request("get", "/recipes/starter/{starterKey}", {
    params: { starterKey: key },
  });
  if (run !== generation || disposed || !scope.current()) return false;
  if (!result.ok && (result.kind !== "error" || result.status !== 404))
    return false;
  if (!(await scope.verify()) || run !== generation || disposed) return false;
  if (result.ok) adopt(result.data);
  else personal.value = null;
  loaded = true;
  return true;
}

function beginLookup(): Promise<boolean> {
  if (loaded) return Promise.resolve(true);
  if (!lookup) {
    const run = generation;
    lookup = refreshCopy().finally(() => {
      if (run === generation) lookup = null;
    });
  }
  return lookup;
}

function invalidate(): void {
  generation++;
  personal.value = null;
  loaded = false;
  lookup = null;
  message.value = "";
  copyBusy.value = actionBusy.value = false;
  finishQuestion("cancel");
}

onMounted(() => void beginLookup());
watch(
  [
    () => source.value.id,
    locale,
    () => props.canCopy,
    sessionRevision,
    session.state,
    session.accountId,
    session.email,
  ],
  () => {
    invalidate();
    if (props.canCopy) void beginLookup();
  },
  { flush: "sync" },
);
onScopeDispose(() => {
  disposed = true;
  invalidate();
});

async function savePersonal(): Promise<boolean> {
  if (!props.canCopy || copyBusy.value) return false;
  const run = generation;
  const scope = starterCopyScope();
  const starter = source.value;
  const current = () =>
    run === generation && !disposed && props.canCopy && scope.current();
  copyBusy.value = true;
  message.value = "";
  try {
    await beginLookup();
    if (!(await scope.verify()) || !current()) return false;
    if (personal.value) return true;
    const result = await request("put", "/recipes/starter/{starterKey}", {
      params: { starterKey: starter.id },
      body: starterCopyInput(starter),
    });
    if (!current()) return false;
    if (!result.ok) {
      message.value = "failed";
      return false;
    }
    if (!(await scope.verify()) || !current()) return false;
    adopt(result.data);
    loaded = true;
    message.value = "saved";
    return true;
  } finally {
    if (run === generation) copyBusy.value = false;
  }
}

async function editPersonal(): Promise<void> {
  const scope = starterCopyScope();
  const run = generation;
  if (
    (await savePersonal()) &&
    run === generation &&
    personal.value &&
    (await scope.verify()) &&
    run === generation
  ) {
    await router.push({
      name: "recipe-edit",
      params: { id: personal.value.id },
    });
  }
}

/** Resolve the optional private copy before, not after, shopping or cooking
 * starts. The controls then operate on the selected recipe and meal projection. */
async function prepareMeal(): Promise<boolean> {
  if (!props.canCopy) return true;
  if (actionBusy.value || copyBusy.value) return false;
  const run = generation;
  const scope = starterCopyScope();
  const current = () =>
    run === generation && !disposed && props.canCopy && scope.current();
  actionBusy.value = true;
  message.value = "";
  try {
    if (!(await scope.verify()) || !current()) return false;
    if (!(await beginLookup())) {
      if (!current() || !(await scope.verify())) return false;
      // A failure of optional copy discovery must not make cooking unusable.
      message.value = "failed";
      return true;
    }
    if (!current()) return false;
    if (personal.value) return true;
    const result = await request("get", "/account/starter-copy-preference");
    if (!current() || !(await scope.verify()) || !current()) return false;
    if (!result.ok || !isCopyMode(result.data?.mode)) {
      message.value = "preferenceFailed";
      return true;
    }
    if (result.data.mode === "NEVER") return true;
    if (result.data.mode === "ALWAYS") {
      const copied = await savePersonal();
      return copied || (current() && (await scope.verify()) && current());
    }
    const choice = await ask();
    if (!current() || choice === "cancel" || !(await scope.verify()))
      return false;
    let preferenceFailed = false;
    if (choice === "always" || choice === "never") {
      const preference = await request(
        "put",
        "/account/starter-copy-preference",
        {
          body: { mode: choice === "always" ? "ALWAYS" : "NEVER" },
        },
      );
      if (!current() || !(await scope.verify()) || !current()) return false;
      if (!preference.ok) {
        preferenceFailed = true;
        message.value = "preferenceFailed";
      }
    }
    if (choice === "once" || choice === "always") {
      const copied = await savePersonal();
      if (preferenceFailed && current()) message.value = "preferenceFailed";
      return copied || (current() && (await scope.verify()) && current());
    }
    return true;
  } finally {
    if (run === generation) actionBusy.value = false;
  }
}

watch(source, (next, previous) => {
  if (next.id !== previous.id || next.servings !== previous.servings)
    servings.value = next.servings;
});
watch(
  [sessionRevision, () => props.variantsEnabled, () => props.mealEnabled],
  () => {
    chosenId.value = props.recipe.id;
    servings.value = props.recipe.servings;
  },
);
const projection = computed(() =>
  projectServings(baseRecipe.value, servings.value, locale.value),
);
const changed = computed(
  () =>
    originalServings.value !== null &&
    servings.value !== originalServings.value,
);
const meal = computed(() => ({
  ...projection.value.recipe,
  ...(changed.value
    ? {
        preparationReview: [
          t("recipes.meal.scaledReview"),
          ...(projection.value.needsReview
            ? [t("recipes.meal.unscaledReview")]
            : []),
        ].join(" "),
      }
    : {}),
}));
const missingIds = computed(() =>
  props.pantryIds == null
    ? null
    : new Set(
        meal.value.ingredients
          .filter(({ ingredientId }) => !props.pantryIds!.has(ingredientId))
          .map(({ ingredientId }) => ingredientId),
      ),
);
const missingOnly = ref(false);
watch(missingIds, (ids) => {
  if (!ids?.size) missingOnly.value = false;
});
const visibleIngredients = computed(() =>
  meal.value.ingredients.filter(
    ({ ingredientId }) =>
      !missingOnly.value || missingIds.value?.has(ingredientId),
  ),
);
const steps = computed(() => splitSteps(meal.value.instructions));
</script>

<template>
  <div class="starter-meal">
    <HeroCard tone="violet" variant="detail">
      <template #title>{{ personal?.name ?? recipe.name }}</template>
      <template #subtitle>{{
        personal ? t("recipes.starterCopy.privateCopy") : recipe.summary
      }}</template>
      <template v-if="baseRecipe.preparationMinutes || originalServings" #chip>
        <span v-if="baseRecipe.preparationMinutes">{{
          t("recipes.detail.minutesChip", {
            count: baseRecipe.preparationMinutes,
          })
        }}</span>
        <span v-if="baseRecipe.preparationMinutes && originalServings">{{
          " · "
        }}</span>
        <span v-if="originalServings">{{
          t("recipes.detail.servingsChip", { count: servings })
        }}</span>
      </template>
    </HeroCard>
    <section v-if="canCopy" class="surface starter-copy-actions">
      <RouterLink
        v-if="personal"
        class="btn-secondary"
        :to="{ name: 'recipe', params: { id: personal.id } }"
      >
        {{ t("recipes.starterCopy.open") }}
      </RouterLink>
      <button
        v-else
        type="button"
        class="btn-primary"
        :disabled="copyBusy || actionBusy"
        @click="savePersonal"
      >
        {{ t("recipes.starterCopy.save") }}
      </button>
      <p v-if="message === 'saved'" role="status">
        {{ t("recipes.starterCopy.saved") }}
      </p>
      <p v-if="message === 'failed'" role="alert">
        {{ t("recipes.starterCopy.failed") }}
      </p>
      <p v-if="message === 'preferenceFailed'" role="alert">
        {{ t("recipes.starterCopy.preferenceFailed") }}
      </p>
    </section>
    <dialog
      v-if="question"
      ref="dialog"
      class="starter-copy-question"
      :aria-labelledby="questionId"
      @cancel.prevent="finishQuestion('cancel')"
    >
      <h2 :id="questionId">{{ t("recipes.starterCopy.question") }}</h2>
      <p>{{ t("recipes.starterCopy.questionText") }}</p>
      <div class="starter-copy-choices">
        <button
          ref="saveOnceButton"
          type="button"
          class="btn-primary"
          @click="finishQuestion('once')"
        >
          {{ t("recipes.starterCopy.once") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          @click="finishQuestion('always')"
        >
          {{ t("recipes.starterCopy.always") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          @click="finishQuestion('skip')"
        >
          {{ t("recipes.starterCopy.skip") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          @click="finishQuestion('never')"
        >
          {{ t("recipes.starterCopy.never") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          @click="finishQuestion('cancel')"
        >
          {{ t("recipes.form.cancel") }}
        </button>
      </div>
    </dialog>
    <section
      v-if="mealEnabled || (variantsEnabled && recipe.variants.length)"
      class="surface starter-meal__plan"
      :aria-label="t('recipes.meal.plan')"
    >
      <div
        v-if="variantsEnabled && recipe.variants.length"
        class="starter-meal__options"
        role="group"
        :aria-label="t('recipes.meal.version')"
      >
        <button
          type="button"
          class="btn-secondary"
          :aria-pressed="chosenId === recipe.id"
          @click="chosenId = recipe.id"
        >
          {{ t("recipes.meal.original") }}
        </button>
        <button
          v-for="variant in recipe.variants"
          :key="variant.id"
          type="button"
          class="btn-secondary"
          :aria-pressed="chosenId === variant.id"
          @click="chosenId = variant.id"
        >
          {{
            t(
              variant.diet === "vegan"
                ? "recipes.meal.vegan"
                : "recipes.meal.vegetarian",
            )
          }}
        </button>
      </div>
      <div v-if="source.id !== recipe.id" class="starter-meal__preview">
        <strong>{{ source.name }}</strong>
        <p>{{ source.summary }}</p>
      </div>
      <ServingPicker
        v-if="mealEnabled && originalServings !== null"
        v-model="servings"
        :original="originalServings"
      />
      <p v-if="changed">{{ t("recipes.meal.scaledReview") }}</p>
      <p v-if="changed && projection.needsReview">
        {{ t("recipes.meal.unscaledReview") }}
      </p>
      <template v-if="mealEnabled">
        <RecipeShoppingAction
          :enabled="true"
          :ingredients="meal.ingredients"
          :missing-ids="missingIds"
          :before-begin="prepareMeal"
        />
        <CookingMode
          launch-in-hub
          :recipe="meal"
          :missing-ids="missingIds"
          :before-start="prepareMeal"
        />
      </template>
    </section>
    <section
      class="surface starter-meal__section"
      aria-labelledby="starter-ingredients"
    >
      <div class="starter-meal__section-head">
        <AppIcon name="basket" :size="24" />
        <h2 id="starter-ingredients">{{ t("recipes.detail.ingredients") }}</h2>
        <RouterLink
          v-if="canCopy && personal"
          class="btn-secondary starter-meal__copy"
          :to="{ name: 'recipe-edit', params: { id: personal.id } }"
          >{{ t("recipes.starterCopy.edit") }}</RouterLink
        >
        <button
          v-else-if="canCopy"
          type="button"
          class="btn-secondary starter-meal__copy"
          :disabled="copyBusy || actionBusy"
          @click="editPersonal"
        >
          {{ t("recipes.meal.editCopy") }}
        </button>
      </div>
      <template v-if="missingIds !== null">
        <div v-if="missingIds.size" class="starter-meal__options">
          <strong>{{
            t("matching.missingSummary", { count: missingIds.size })
          }}</strong>
          <button
            type="button"
            class="btn-secondary"
            :aria-pressed="missingOnly"
            @click="missingOnly = !missingOnly"
          >
            {{ t("recipes.detail.missingOnly") }}
          </button>
        </div>
        <p class="starter-meal__hint">
          {{
            missingIds.size
              ? t("recipes.detail.presenceHint")
              : t("matching.allPresent")
          }}
        </p>
      </template>
      <ul class="starter-meal__ingredients">
        <li
          v-for="line in visibleIngredients"
          :key="line.ingredientId"
          :class="{
            'starter-meal__missing': missingIds?.has(line.ingredientId),
          }"
        >
          <strong>{{ line.quantity }}</strong><span>{{ line.name }}</span>
          <span v-if="missingIds !== null" class="starter-meal__status">
            <template v-if="missingIds.has(line.ingredientId)">{{
              t("recipes.detail.ingredientMissing")
            }}</template>
            <template v-else
              ><span aria-hidden="true">{{
                t("recipes.detail.ingredientPresent")
              }}</span
              ><span class="visually-hidden">{{
                t("recipes.detail.inPantry")
              }}</span></template
            >
          </span>
        </li>
      </ul>
      <RecipeThumbnail v-if="!personal" :recipe-id="source.id" />
      <RouterLink
        v-if="canCopy && personal"
        class="starter-meal__duplicate"
        :to="{ name: 'recipe-create', query: { starter: source.id } }"
      >
        {{ t("recipes.starterCopy.separateCopy") }}
      </RouterLink>
    </section>
    <section
      class="surface starter-meal__section"
      aria-labelledby="starter-preparation"
    >
      <div class="starter-meal__section-head">
        <AppIcon name="fork" :size="24" />
        <h2 id="starter-preparation">{{ t("recipes.detail.instructions") }}</h2>
      </div>
      <ol class="starter-meal__steps">
        <li v-for="(step, index) in steps" :key="index">{{ step }}</li>
      </ol>
    </section>
    <section
      v-if="variantsEnabled && recipe.variants.length"
      class="surface starter-meal__section"
      :aria-label="t('recipes.meal.version')"
    >
      <StarterVariantComparison
        v-for="variant in recipe.variants"
        :key="variant.id"
        :source-id="recipe.id"
        :variant-id="variant.id"
        :pantry-ids="pantryIds"
      />
      <p class="starter-meal__hint">{{ messages.dietHint }}</p>
    </section>
  </div>
</template>

<style scoped>
.starter-meal {
  min-width: 0;
}
.starter-copy-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  margin-block: var(--space-3);
}
.starter-copy-actions p {
  margin: 0;
}
.starter-copy-actions button,
.starter-copy-actions a {
  min-height: 44px;
  margin: 0;
  align-content: center;
}
.starter-copy-question {
  width: min(32rem, calc(100vw - 2rem));
  padding: 1.25rem;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.starter-copy-question h2 {
  margin-top: 0;
}
.starter-copy-choices {
  display: grid;
  gap: var(--space-2);
}
.starter-copy-choices button {
  min-height: 44px;
  margin: 0;
}
.starter-meal__duplicate {
  display: inline-block;
  margin-block: var(--space-2);
}
.starter-meal__options {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.starter-meal__options button {
  min-height: 44px;
  margin: 0;
}
.starter-meal__options button[aria-pressed="true"] {
  background: var(--violet);
  color: white;
  border-color: var(--violet);
}
.starter-meal__preview {
  margin-block: var(--space-1);
}
.starter-meal__plan,
.starter-meal__section {
  margin-block: var(--space-3);
}
.starter-meal__section-head {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}
.starter-meal__section-head h2 {
  margin: 0;
  flex: 1;
  min-width: 0;
}
.starter-meal__copy {
  min-height: 44px;
  margin: 0;
  align-content: center;
}
.starter-meal__ingredients {
  list-style: none;
  margin: var(--space-2) 0;
  padding: 0;
}
.starter-meal__ingredients li {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
  gap: var(--space-2);
  padding: 10px 6px;
  border-bottom: 1px solid var(--border);
  overflow-wrap: anywhere;
}
.starter-meal__missing {
  background: var(--surface-muted, var(--surface));
}
.starter-meal__status {
  font-size: 0.9rem;
  font-weight: 600;
}
.starter-meal__hint {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.starter-meal__options {
  align-items: center;
}
.starter-meal__section :deep(.recipe-thumbnail) {
  max-width: 360px;
}
.starter-meal__steps {
  padding-inline-start: 1.5rem;
}
.starter-meal__steps li {
  padding-block: 8px;
  overflow-wrap: anywhere;
}
</style>

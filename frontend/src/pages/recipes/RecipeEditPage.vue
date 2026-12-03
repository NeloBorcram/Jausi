<script setup lang="ts">
import { nextTick, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import IngredientInput from "../../components/IngredientInput.vue";
import LeaveDialog from "../../components/LeaveDialog.vue";
import { errorText } from "../../i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import { useLeaveGuard } from "../../recipes/useLeaveGuard";
import { MAX_INGREDIENTS, useRecipeForm } from "../../recipes/useRecipeForm";
import type { Ingredient } from "../../components/useIngredientSuggestions";

const { t } = useI18n();
const router = useRouter();
const id = Number(useRoute().params.id);
const form = useRecipeForm(id);
const CANCEL = { name: "recipe", params: { id } };
// Show the form only with the stored recipe, so saving never overwrites unseen data.
const loaded = ref(false);
onMounted(async () => {
  await form.load();
  loaded.value = form.failure.value === null;
});

const leave = useLeaveGuard(form.dirty);
const ingredientInput = ref<InstanceType<typeof IngredientInput> | null>(null);
const FOCUS_IDS: Record<string, string> = {
  name: "recipe-name",
  instructions: "recipe-instructions",
};

/** Message shown instead of "added" when the ingredient cannot be added. */
function refusal(ingredient: Ingredient): string | undefined {
  if (form.lines.value.some((line) => line.ingredientId === ingredient.id)) {
    return t("recipes.form.duplicateIngredient", { name: ingredient.name });
  }
  if (form.lines.value.length >= MAX_INGREDIENTS) {
    return t("recipes.form.ingredientLimit", { max: MAX_INGREDIENTS });
  }
  return undefined;
}

async function focusFirstError(): Promise<void> {
  const field = form.firstErrorField.value;
  await nextTick();
  if (field === "ingredients") ingredientInput.value?.focus();
  else if (field) document.getElementById(FOCUS_IDS[field])?.focus();
}

async function submit(): Promise<void> {
  const saved = await form.save();
  if (saved) await router.push({ name: "recipe", params: { id: saved.id } });
  else await focusFirstError();
}
</script>

<template>
  <h1>{{ t("pages.recipeEdit.title") }}</h1>
  <p v-if="!loaded && form.failure.value" role="alert">
    {{ errorText(form.failure.value) }}
  </p>
  <form v-if="loaded" novalidate @submit.prevent="submit()">
    <p v-if="form.failure.value" role="alert">
      {{ errorText(form.failure.value) }}
    </p>
    <p>
      <label for="recipe-name">{{ t("recipes.form.name") }}</label>
      <input
        id="recipe-name"
        v-model="form.name.value"
        type="text"
        maxlength="100"
        :aria-invalid="form.errorFor('name') ? 'true' : undefined"
        :aria-describedby="
          form.errorFor('name') ? 'recipe-name-error' : undefined
        "
      />
    </p>
    <p v-if="form.errorFor('name')" id="recipe-name-error" role="alert">
      {{ form.errorFor("name") }}
    </p>

    <fieldset>
      <legend>{{ t("recipes.form.ingredients") }}</legend>
      <IngredientInput
        ref="ingredientInput"
        :refusal="refusal"
        @select="form.addIngredient"
      />
      <p v-if="form.lines.value.length === 0">
        {{ t("recipes.form.noIngredients") }}
      </p>
      <ul v-else>
        <li v-for="line in form.lines.value" :key="line.ingredientId">
          <span>{{ line.name }}</span>
          <label :for="`quantity-${line.ingredientId}`">{{
            t("recipes.form.quantityFor", { name: line.name })
          }}</label>
          <input
            :id="`quantity-${line.ingredientId}`"
            type="text"
            maxlength="50"
            :value="line.quantity"
            @input="
              form.setQuantity(
                line.ingredientId,
                ($event.target as HTMLInputElement).value,
              )
            "
          />
          <button
            type="button"
            @click="form.removeIngredient(line.ingredientId)"
          >
            {{ t("recipes.form.remove", { name: line.name }) }}
          </button>
        </li>
      </ul>
      <p v-if="form.errorFor('ingredients')" role="alert">
        {{ form.errorFor("ingredients") }}
      </p>
    </fieldset>

    <p>
      <label for="recipe-instructions">{{
        t("recipes.form.instructions")
      }}</label>
      <textarea
        id="recipe-instructions"
        v-model="form.instructions.value"
        rows="8"
        maxlength="10000"
        :aria-invalid="form.errorFor('instructions') ? 'true' : undefined"
        :aria-describedby="
          form.errorFor('instructions')
            ? 'recipe-instructions-error'
            : undefined
        "
      ></textarea>
    </p>
    <p
      v-if="form.errorFor('instructions')"
      id="recipe-instructions-error"
      role="alert"
    >
      {{ form.errorFor("instructions") }}
    </p>

    <p>
      <button type="submit" :disabled="form.saving.value || writesBlocked">
        {{
          form.saving.value ? t("recipes.form.saving") : t("recipes.form.save")
        }}
      </button>
      <RouterLink :to="CANCEL">{{ t("recipes.form.cancel") }}</RouterLink>
    </p>
  </form>
  <LeaveDialog
    :open="leave.asking.value"
    @stay="leave.stay"
    @discard="leave.discard"
  />
</template>

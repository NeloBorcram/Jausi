<script setup lang="ts">
import { nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import LeaveDialog from "../../components/LeaveDialog.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import RecipeIngredients from "./RecipeIngredients.vue";
import { useLeaveGuard } from "../../recipes/useLeaveGuard";
import { useRecipeForm } from "../../recipes/useRecipeForm";

const { t } = useI18n();
const router = useRouter();
const form = useRecipeForm();
const CANCEL = { name: "archive" };

const leave = useLeaveGuard(form.dirty);
const ingredients = ref<InstanceType<typeof RecipeIngredients> | null>(null);
const FOCUS_IDS: Record<string, string> = {
  name: "recipe-name",
  instructions: "recipe-instructions",
};

async function focusField(field: string | undefined): Promise<void> {
  await nextTick();
  if (field === "ingredients") ingredients.value?.focus();
  else if (field) document.getElementById(FOCUS_IDS[field])?.focus();
}

async function submit(): Promise<void> {
  // Issue #95: never drop typed ingredient text silently. Errors of an earlier save stay.
  if (ingredients.value?.flagUnchosen()) {
    await focusField(form.errorFor("name") ? "name" : "ingredients");
    return;
  }
  const saved = await form.save();
  if (saved) await router.push({ name: "recipe", params: { id: saved.id } });
  else await focusField(form.firstErrorField.value);
}
</script>

<template>
  <h1>{{ t("pages.recipeCreate.title") }}</h1>
  <form novalidate @submit.prevent="submit()">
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

    <RecipeIngredients ref="ingredients" :form="form" />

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

    <WriteAlert v-if="alertText(form.failure.value, 'save')" class="above-save">
      {{ alertText(form.failure.value, "save") }}
    </WriteAlert>
    <WriteAlert
      v-if="form.sessionProblem.value === 'signedOut'"
      class="above-save"
    >
      {{ t("recipes.form.signedOut") }}
      <a href="/login" target="_blank" rel="noopener">{{
        t("recipes.form.signIn")
      }}</a>
    </WriteAlert>
    <WriteAlert
      v-else-if="form.sessionProblem.value === 'otherAccount'"
      class="above-save"
    >
      {{ t("recipes.form.otherAccount") }}
      <a href="/login" target="_blank" rel="noopener">{{
        t("recipes.form.signIn")
      }}</a>
    </WriteAlert>
    <p>
      <button
        type="submit"
        :disabled="form.saving.value || writesBlocked"
        :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
      >
        {{
          form.saving.value ? t("recipes.form.saving") : t("recipes.form.save")
        }}
      </button>
      <RouterLink :to="CANCEL">{{ t("recipes.form.cancel") }}</RouterLink>
    </p>
    <p v-if="writesBlocked" id="write-blocked" class="write-blocked">
      {{ t("offline.writeBlocked") }}
    </p>
  </form>
  <LeaveDialog
    :open="leave.asking.value"
    @stay="leave.stay"
    @discard="leave.discard"
  />
</template>

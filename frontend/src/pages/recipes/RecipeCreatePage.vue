<script setup lang="ts">
import { nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import LeaveDialog from "../../components/LeaveDialog.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import OfflineHint from "../../offline/OfflineHint.vue";
import RecipeFormSections from "./RecipeFormSections.vue";
import { useLeaveGuard } from "../../recipes/useLeaveGuard";
import { useRecipeForm } from "../../recipes/useRecipeForm";
import {
  starterCatalogMessages,
  starterRecipe,
} from "../../recipes/starterCatalog";

const { t, locale } = useI18n();
const router = useRouter();
const route = useRoute();
const starter = writesBlocked.value
  ? undefined
  : starterRecipe(route.query.starter, locale.value);
const form = useRecipeForm(undefined, starter);
const CANCEL = { name: "archive" };

const leave = useLeaveGuard(form.dirty);
const ingredients = ref<InstanceType<typeof RecipeFormSections> | null>(null);
const FOCUS_IDS: Record<string, string> = {
  name: "recipe-name",
  servings: "recipe-servings",
  preparationMinutes: "recipe-minutes",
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
  <div class="recipe-form-page">
    <form class="recipe-form" novalidate @submit.prevent="submit()">
      <p v-if="starter && !writesBlocked" role="status">
        {{ starterCatalogMessages(locale).review }}
      </p>
      <RecipeFormSections ref="ingredients" :form="form" create />

      <WriteAlert
        v-if="alertText(form.failure.value, 'save')"
        class="above-save"
      >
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
      <div class="recipe-form-actions">
        <OfflineHint v-if="writesBlocked" id="write-blocked">
          {{ t("offline.writeBlocked") }}
        </OfflineHint>
        <p class="recipe-form-buttons recipe-form-buttons--end">
          <button
            type="submit"
            :disabled="form.saving.value || writesBlocked"
            :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
          >
            {{
              form.saving.value
                ? t("recipes.form.saving")
                : t("recipes.form.save")
            }}
          </button>
          <RouterLink :to="CANCEL">{{ t("recipes.form.cancel") }}</RouterLink>
        </p>
      </div>
    </form>
  </div>
  <LeaveDialog
    :open="leave.asking.value"
    @stay="leave.stay"
    @discard="leave.discard"
  />
</template>

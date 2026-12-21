<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import LeaveDialog from "../../components/LeaveDialog.vue";
import NotFoundCard from "../../components/NotFoundCard.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import { readRecipes } from "../../offline/offlineCache";
import { onReconnect, writesBlocked } from "../../offline/offlineStatus";
import OfflineHint from "../../offline/OfflineHint.vue";
import RecipeFormSections from "./RecipeFormSections.vue";
import { useLeaveGuard } from "../../recipes/useLeaveGuard";
import { useRecipeForm } from "../../recipes/useRecipeForm";

const { t } = useI18n();
const router = useRouter();
const id = Number(useRoute().params.id);
const form = useRecipeForm(id);
const CANCEL = { name: "recipe", params: { id } };
// Show the form only with the stored recipe, so saving never overwrites unseen data.
const loaded = ref(false);
// The load failed without a connection and this device holds no copy of the recipe.
const nothingStored = ref(false);
let loading = false;
async function load(): Promise<void> {
  // A second load answering later would overwrite what was typed into the first one's form.
  if (loading) return;
  loading = true;
  await form.load();
  loading = false;
  loaded.value = form.failure.value === null;
  nothingStored.value =
    form.failure.value?.kind === "offline" &&
    !readRecipes()?.data.some((recipe) => recipe.id === id);
  // Once the form is filled, a reconnect must not overwrite what was typed.
  if (loaded.value) stopReloading();
}
// Registered only until then, so the page does not stay blank after a failed load.
const stopReloading = onReconnect(load);
onUnmounted(stopReloading);
onMounted(load);

const notFound = computed(() => {
  const failure = form.failure.value;
  return failure?.kind === "error" && failure.error.code === "NOT_FOUND";
});

const leave = useLeaveGuard(form.dirty);
const ingredients = ref<InstanceType<typeof RecipeFormSections> | null>(null);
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
  <NotFoundCard
    v-if="notFound"
    :title="alertText(form.failure.value) ?? ''"
    :to="CANCEL"
    :button-label="t('errors.notFoundBack')"
    alert
  />
  <div v-else class="recipe-form-page">
    <h1>{{ t("pages.recipeEdit.title") }}</h1>
    <p
      v-if="!loaded && alertText(form.failure.value)"
      role="alert"
      class="back-clear"
    >
      {{ alertText(form.failure.value) }}
    </p>
    <template v-if="nothingStored">
      <p>{{ t("offline.nothingStored") }}</p>
      <p>
        <button type="button" @click="load">{{ t("status.retry") }}</button>
      </p>
    </template>
    <p v-else-if="!loaded && form.failure.value?.kind === 'offline'">
      {{ t("offline.editNeedsConnection") }}
    </p>
    <form
      v-if="loaded"
      class="recipe-form"
      novalidate
      @submit.prevent="submit()"
    >
      <RecipeFormSections ref="ingredients" :form="form" />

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
        <p class="recipe-form-buttons">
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

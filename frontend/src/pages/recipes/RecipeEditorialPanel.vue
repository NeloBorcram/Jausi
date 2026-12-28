<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { integrationRequest } from "../../api/client";
import type { components } from "../../api/schema";
import { alertText } from "../../i18n";
import { sessionRevision } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import {
  parsePortableRecipe,
  portableTemplate,
} from "../../recipes/portableRecipe";

defineProps<{ publisher: boolean }>();
const { t } = useI18n();
type Draft = components["schemas"]["CatalogRecipeDraft"];
type Input = components["schemas"]["CatalogRecipeInput"];
const drafts = ref<Draft[]>([]);
const selected = ref<Draft | null>(null);
const de = ref("");
const en = ref("");
const reviewed = ref(false);
const busy = ref(false);
const error = ref("");
watch(
  sessionRevision,
  () => {
    drafts.value = [];
    selected.value = null;
    de.value = "";
    en.value = "";
    error.value = "";
    reviewed.value = false;
  },
  { flush: "sync" },
);
watch([de, en], () => {
  reviewed.value = false;
});
function choose(draft: Draft | null) {
  selected.value = draft;
  de.value = draft?.recipe.de ? JSON.stringify(draft.recipe.de, null, 2) : "";
  en.value = draft?.recipe.en ? JSON.stringify(draft.recipe.en, null, 2) : "";
  reviewed.value = false;
}
async function load() {
  const revision = sessionRevision.value;
  const result = await integrationRequest("get", "/v1/catalog/drafts");
  if (revision !== sessionRevision.value) return;
  if (result.ok) drafts.value = result.data;
  else error.value = alertText(result) ?? t("recipeIntegration.failed");
}
onMounted(load);
async function save() {
  const revision = sessionRevision.value;
  let recipe: Input;
  try {
    recipe = {
      de: de.value.trim() ? parsePortableRecipe(de.value) : null,
      en: en.value.trim() ? parsePortableRecipe(en.value) : null,
    };
  } catch {
    error.value = t("recipeIntegration.invalidJson");
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    const result = selected.value
      ? await integrationRequest("put", "/v1/catalog/drafts/{id}", {
          params: { id: selected.value.id },
          body: { revision: selected.value.revision, recipe },
        })
      : await integrationRequest("post", "/v1/catalog/drafts", {
          body: recipe,
        });
    if (revision !== sessionRevision.value) return;
    if (result.ok) {
      choose(result.data);
      await load();
    } else
      error.value = alertText(result, "save") ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}
async function transition(action: "REVIEW" | "RETURN" | "PUBLISH" | "ARCHIVE") {
  if (!selected.value) return;
  const revision = sessionRevision.value;
  busy.value = true;
  error.value = "";
  try {
    const result = await integrationRequest(
      "post",
      "/v1/catalog/drafts/{id}/transition",
      {
        params: { id: selected.value.id },
        body: { revision: selected.value.revision, action },
      },
    );
    if (revision !== sessionRevision.value) return;
    if (result.ok) {
      choose(result.data);
      await load();
    } else
      error.value = alertText(result, "save") ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="surface integration-panel">
    <h2>{{ t("recipeIntegration.editorial") }}</h2>
    <p>{{ t("recipeIntegration.editorialHelp") }}</p>
    <button
      class="btn-secondary"
      type="button"
      :disabled="busy"
      @click="choose(null)"
    >
      {{ t("recipeIntegration.newDraft") }}
    </button>
    <ul class="integration-list">
      <li v-for="draft in drafts" :key="draft.id">
        <button
          class="btn-secondary"
          type="button"
          :disabled="busy"
          @click="choose(draft)"
        >
          {{ draft.recipe.de?.name ?? draft.recipe.en?.name }}{{ " – " }}
          {{ t(`recipeIntegration.state.${draft.state}`) }}
        </button>
      </li>
    </ul>
    <p v-if="selected">
      {{ t(`recipeIntegration.state.${selected.state}`) }}{{ " · " }}
      {{ selected.revision }}
    </p>
    <label for="editorial-de">{{ t("recipeIntegration.german") }}</label>
    <textarea
      id="editorial-de"
      v-model="de"
      rows="6"
      spellcheck="false"
      :disabled="
        busy || writesBlocked || (!!selected && selected.state !== 'DRAFT')
      "
    />
    <label for="editorial-en">{{ t("recipeIntegration.english") }}</label>
    <textarea
      id="editorial-en"
      v-model="en"
      rows="6"
      spellcheck="false"
      :disabled="
        busy || writesBlocked || (!!selected && selected.state !== 'DRAFT')
      "
    />
    <div v-if="!selected" class="integration-actions">
      <button
        type="button"
        class="btn-secondary"
        :disabled="busy"
        @click="
          de = JSON.stringify(portableTemplate('de'), null, 2);
          en = JSON.stringify(portableTemplate('en'), null, 2);
        "
      >
        {{ t("recipeIntegration.template") }}
      </button>
    </div>
    <button
      v-if="!selected || selected.state === 'DRAFT'"
      class="btn-primary"
      type="button"
      :disabled="busy || writesBlocked || (!de.trim() && !en.trim())"
      @click="save"
    >
      {{ t("recipeIntegration.saveDraft") }}
    </button>
    <button
      v-if="selected?.state === 'DRAFT'"
      class="btn-secondary"
      type="button"
      :disabled="
        busy ||
        writesBlocked ||
        de !==
          (selected.recipe.de
            ? JSON.stringify(selected.recipe.de, null, 2)
            : '') ||
        en !==
          (selected.recipe.en
            ? JSON.stringify(selected.recipe.en, null, 2)
            : '')
      "
      @click="transition('REVIEW')"
    >
      {{ t("recipeIntegration.submitReview") }}
    </button>
    <template v-if="selected?.state === 'IN_REVIEW'">
      <button
        class="btn-secondary"
        type="button"
        :disabled="busy || writesBlocked"
        @click="transition('RETURN')"
      >
        {{ t("recipeIntegration.returnDraft") }}
      </button>
      <label v-if="publisher" class="integration-check"
        ><input v-model="reviewed" type="checkbox" />{{
          t("recipeIntegration.publishReview")
        }}</label
      >
      <button
        v-if="publisher"
        class="btn-primary"
        type="button"
        :disabled="!reviewed || busy || writesBlocked"
        @click="transition('PUBLISH')"
      >
        {{ t("recipeIntegration.publish") }}
      </button>
    </template>
    <button
      v-if="publisher && selected?.state === 'PUBLISHED'"
      class="btn-secondary"
      type="button"
      :disabled="busy || writesBlocked"
      @click="transition('ARCHIVE')"
    >
      {{ t("recipeIntegration.archive") }}
    </button>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

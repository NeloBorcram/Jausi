<script setup lang="ts">
import { ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { integrationRequest } from "../../api/client";
import { alertText } from "../../i18n";
import { writesBlocked } from "../../offline/offlineStatus";
import { sessionRevision } from "../../account/useSession";
import {
  type RecipePreview,
  parsePortableRecipe,
  portableTemplate,
  adaptiveTemplate,
  withVariantMapping,
  withMapping,
  downloadPortableRecipe,
} from "../../recipes/portableRecipe";

const { t, locale } = useI18n();
const router = useRouter();
const raw = ref("");
const preview = ref<RecipePreview | null>(null);
const busy = ref(false);
const error = ref("");
const reviewed = ref(false);
let requestId = "";
let generation = 0;
watch(
  raw,
  () => {
    preview.value = null;
    reviewed.value = false;
    requestId = "";
    generation++;
  },
  { flush: "sync" },
);
watch(
  sessionRevision,
  () => {
    raw.value = "";
    preview.value = null;
    error.value = "";
    reviewed.value = false;
    requestId = "";
    generation++;
  },
  { flush: "sync" },
);

async function readFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  const revision = sessionRevision.value;
  if (file && file.size <= 256 * 1024) {
    try {
      const value = await file.text();
      if (revision === sessionRevision.value) raw.value = value;
    } catch {
      error.value = t("recipeIntegration.invalidJson");
    }
  } else if (file) error.value = t("recipeIntegration.invalidJson");
  input.value = "";
}

async function resolve() {
  error.value = "";
  let document;
  try {
    document = parsePortableRecipe(raw.value);
  } catch {
    error.value = t("recipeIntegration.invalidJson");
    return;
  }
  const run = generation;
  busy.value = true;
  try {
    const response = await integrationRequest(
      "post",
      "/v1/recipe-imports/preview",
      {
        body: document,
      },
    );
    if (run !== generation) return;
    if (response.ok) {
      preview.value = response.data;
      reviewed.value = false;
      requestId ||= crypto.randomUUID();
    } else error.value = alertText(response) ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}

async function map(index: number, event: Event) {
  if (!preview.value) return;
  const selected = (event.target as HTMLSelectElement).value;
  const updated = withMapping(
    preview.value.recipe,
    index,
    selected ? Number(selected) : null,
  );
  raw.value = JSON.stringify(updated, null, 2);
  await resolve();
}

function variantMapping(kind: "vegan" | "vegetarian", index: number) {
  return preview.value?.variantMappings?.find((v) => v.kind === kind)?.mappings[
    index
  ];
}
function variantMappingLabel(kind: "vegan" | "vegetarian", index: number) {
  const status = variantMapping(kind, index)?.status;
  return status ? t(`recipeIntegration.mapping.${status}`) : "";
}
async function mapVariant(
  kind: "vegan" | "vegetarian",
  index: number,
  event: Event,
) {
  if (!preview.value) return;
  const selected = (event.target as HTMLSelectElement).value;
  raw.value = JSON.stringify(
    withVariantMapping(
      preview.value.recipe,
      kind,
      index,
      selected ? Number(selected) : null,
    ),
    null,
    2,
  );
  await resolve();
}
async function save() {
  if (
    !reviewed.value ||
    !preview.value?.ready ||
    !requestId ||
    writesBlocked.value
  )
    return;
  const run = generation;
  busy.value = true;
  error.value = "";
  try {
    const response = await integrationRequest("post", "/v1/recipe-imports", {
      body: { requestId, recipe: preview.value.recipe },
    });
    if (run !== generation) return;
    if (response.ok)
      await router.push({ name: "recipe", params: { id: response.data.id } });
    else
      error.value =
        alertText(response, "save") ?? t("recipeIntegration.failed");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="surface integration-panel">
    <h2>{{ t("recipeIntegration.import") }}</h2>
    <p>{{ t("recipeIntegration.importHelp") }}</p>
    <div class="integration-actions">
      <a href="/schemas/recipe/v1.json" download>{{
        t("recipeIntegration.schema")
      }}</a>
      <a href="/schemas/recipe/v1.1.json" download>{{
        t("adaptiveCooking.schema")
      }}</a>
      <button
        class="btn-secondary"
        type="button"
        @click="downloadPortableRecipe(adaptiveTemplate(locale))"
      >
        {{ t("adaptiveCooking.template") }}
      </button>
      <button
        class="btn-secondary"
        type="button"
        @click="downloadPortableRecipe(portableTemplate(locale))"
      >
        {{ t("recipeIntegration.template") }}
      </button>
    </div>
    <label for="import-file">{{ t("recipeIntegration.file") }}</label>
    <input
      id="import-file"
      type="file"
      accept=".json,application/json"
      :disabled="busy || writesBlocked"
      @change="readFile"
    />
    <label for="recipe-json">{{ t("recipeIntegration.json") }}</label>
    <textarea
      id="recipe-json"
      v-model="raw"
      rows="8"
      spellcheck="false"
      :disabled="busy || writesBlocked"
    />
    <button
      class="btn-primary"
      type="button"
      :disabled="busy || writesBlocked || !raw.trim()"
      @click="resolve"
    >
      {{ t("recipeIntegration.preview") }}
    </button>
    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="preview" class="integration-result">
      <h3>{{ preview.recipe.name }}</h3>
      <p>{{ t("recipeIntegration.reviewMappings") }}</p>
      <ul class="integration-list">
        <li v-for="(line, index) in preview.recipe.ingredients" :key="index">
          <strong>{{ line.name }} {{ line.quantity }}</strong>
          <span v-if="preview.mappings[index]?.status === 'RESOLVED'">{{
            preview.mappings[index]?.candidates.find(
              (c) => c.id === line.ingredientId,
            )?.name
          }}</span>
          <template v-else>
            <span role="status">{{
              t(`recipeIntegration.mapping.${preview.mappings[index]?.status}`)
            }}</span>
            <select
              v-if="preview.mappings[index]?.candidates.length"
              :aria-label="line.name"
              :value="line.ingredientId ?? ''"
              :disabled="busy"
              @change="map(index, $event)"
            >
              <option value="">{{ t("recipeIntegration.select") }}</option>
              <option
                v-for="candidate in preview.mappings[index]?.candidates"
                :key="candidate.id"
                :value="candidate.id"
              >
                {{ candidate.name }}
              </option>
            </select>
          </template>
        </li>
      </ul>
      <h3>{{ t("recipeIntegration.steps") }}</h3>
      <ol>
        <li v-for="(step, index) in preview.recipe.steps" :key="index">
          {{ step }}
        </li>
      </ol>
      <template v-if="preview.recipe.schemaVersion === '1.1'">
        <details
          v-for="help in preview.recipe.stepDetails ?? []"
          :key="help.stepIndex"
        >
          <summary>
            {{ t("cooking.stepNumber", { step: help.stepIndex + 1 }) }}
            {{ t("adaptiveCooking.details") }}
          </summary>
          <p v-if="help.details">{{ help.details }}</p>
          <p v-if="help.beginner">{{ help.beginner }}</p>
          <p v-if="help.readyWhen">{{ help.readyWhen }}</p>
          <p v-if="help.commonMistakes">{{ help.commonMistakes }}</p>
        </details>
        <section
          v-for="variant in preview.recipe.variants ?? []"
          :key="variant.kind"
        >
          <h3>
            {{
              variant.kind === "vegan"
                ? t("adaptiveCooking.vegan")
                : t("adaptiveCooking.vegetarian")
            }}
          </h3>
          <p>{{ t("adaptiveCooking.unverified") }}</p>
          <ul class="integration-list">
            <li v-for="(line, index) in variant.ingredients" :key="index">
              <strong>{{ line.name }} {{ line.quantity }}</strong>
              <span>{{ variantMappingLabel(variant.kind, index) }}</span>
              <select
                v-if="
                  variantMapping(variant.kind, index)?.status !== 'RESOLVED'
                "
                :aria-label="line.name"
                :value="line.ingredientId ?? ''"
                :disabled="busy"
                @change="mapVariant(variant.kind, index, $event)"
              >
                <option value="">{{ t("recipeIntegration.select") }}</option>
                <option
                  v-for="candidate in variantMapping(variant.kind, index)
                    ?.candidates ?? []"
                  :key="candidate.id"
                  :value="candidate.id"
                >
                  {{ candidate.name }}
                </option>
              </select>
            </li>
          </ul>
          <ol>
            <li v-for="(step, index) in variant.steps" :key="index">
              {{ step }}
            </li>
          </ol>
          <details
            v-for="help in variant.stepDetails ?? []"
            :key="help.stepIndex"
          >
            <summary>
              {{ t("cooking.stepNumber", { step: help.stepIndex + 1 }) }}
              {{ t("adaptiveCooking.details") }}
            </summary>
            <p>{{ help.details }}</p>
            <p>{{ help.beginner }}</p>
            <p>{{ help.readyWhen }}</p>
            <p>{{ help.commonMistakes }}</p>
          </details>
        </section>
      </template>
      <label v-if="preview.ready" class="integration-check">
        <input
          v-model="reviewed"
          type="checkbox"
          :disabled="busy || writesBlocked"
        />
        {{ t("recipeIntegration.reviewed") }}
      </label>
      <button
        class="btn-primary"
        type="button"
        :disabled="!preview.ready || !reviewed || busy || writesBlocked"
        @click="save"
      >
        {{ t("recipeIntegration.save") }}
      </button>
    </div>
  </section>
</template>

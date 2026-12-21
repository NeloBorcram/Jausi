<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import {
  MAX_INSTRUCTIONS_LENGTH,
  MAX_NAME_LENGTH,
  type RecipeForm,
} from "../../recipes/useRecipeForm";
import AppIcon from "../../components/AppIcon.vue";
import RecipeCreateHead from "./RecipeCreateHead.vue";
import RecipeIngredients from "./RecipeIngredients.vue";

/**
 * The cards of the recipe form. Edit (#172 part 3): three numbered style-B cards, basics,
 * ingredients and preparation. Create: the violet head card (name, servings, time) and the
 * cards Ingredients and Preparation with icon tiles, like the recipe page. Every error shows
 * below its field in its card.
 */
const props = defineProps<{ form: RecipeForm; create?: boolean }>();
// The fields are refs of the form; binding them directly does not replace the prop.
const { name, instructions } = props.form;
const { t, locale } = useI18n();

// After a language switch the chosen ingredients show their names in the new language.
// The catalog answers in the requested language; without a connection the names stay.
watch(locale, async () => {
  if (props.form.lines.value.length === 0) return;
  const result = await request("get", "/ingredients", {});
  if (!result.ok) return;
  const names = new Map(result.data.map((item) => [item.id, item.name]));
  for (const line of props.form.lines.value) {
    line.name = names.get(line.ingredientId) ?? line.name;
  }
});

const ingredients = ref<InstanceType<typeof RecipeIngredients> | null>(null);
defineExpose({
  focus: () => ingredients.value?.focus(),
  flagUnchosen: () => ingredients.value?.flagUnchosen() ?? false,
});
</script>

<template>
  <RecipeCreateHead v-if="create" :form="form" />
  <section
    v-else
    class="surface recipe-card"
    aria-labelledby="recipe-section-basics"
  >
    <h2 id="recipe-section-basics" class="recipe-card-title">
      <span class="recipe-card-number" aria-hidden="true">{{ 1 }}</span>
      <span class="recipe-card-label">{{
        t("recipes.form.sectionBasics")
      }}</span>
    </h2>
    <div class="recipe-field">
      <label for="recipe-name">{{ t("recipes.form.name") }}</label>
      <input
        id="recipe-name"
        v-model="name"
        type="text"
        :maxlength="MAX_NAME_LENGTH"
        :aria-invalid="form.errorFor('name') ? 'true' : undefined"
        :aria-describedby="
          form.errorFor('name') ? 'recipe-name-error' : undefined
        "
      />
      <p v-if="form.errorFor('name')" id="recipe-name-error" role="alert">
        {{ form.errorFor("name") }}
      </p>
    </div>
  </section>

  <section
    class="surface recipe-card"
    :class="{ 'recipe-card--white': create }"
    aria-labelledby="recipe-section-ingredients"
  >
    <RecipeIngredients
      ref="ingredients"
      :form="form"
      heading-id="recipe-section-ingredients"
      :tile="create"
    />
  </section>

  <section
    class="surface recipe-card"
    :class="{ 'recipe-card--white': create }"
    aria-labelledby="recipe-section-preparation"
  >
    <h2 id="recipe-section-preparation" class="recipe-card-title">
      <span v-if="create" class="recipe-card-tile" aria-hidden="true">
        <AppIcon name="fork" :size="24" />
      </span>
      <span v-else class="recipe-card-number" aria-hidden="true">{{ 3 }}</span>
      <span class="recipe-card-label">{{
        t("recipes.form.instructions")
      }}</span>
    </h2>
    <div class="recipe-field">
      <!-- The heading shows the same word; the label names the field for screen readers. -->
      <label for="recipe-instructions" class="visually-hidden">{{
        t("recipes.form.instructions")
      }}</label>
      <textarea
        id="recipe-instructions"
        v-model="instructions"
        rows="8"
        :maxlength="MAX_INSTRUCTIONS_LENGTH"
        :placeholder="
          create ? t('recipes.form.instructionsPlaceholder') : undefined
        "
        :aria-invalid="form.errorFor('instructions') ? 'true' : undefined"
        :aria-describedby="
          [
            form.errorFor('instructions') ? 'recipe-instructions-error' : '',
            create ? 'recipe-instructions-hint' : '',
          ]
            .join(' ')
            .trim() || undefined
        "
      ></textarea>
      <p
        v-if="form.errorFor('instructions')"
        id="recipe-instructions-error"
        role="alert"
      >
        {{ form.errorFor("instructions") }}
      </p>
      <p v-if="create" id="recipe-instructions-hint" class="recipe-hint">
        {{ t("recipes.detail.preparationHint") }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { MAX_NAME_LENGTH, type RecipeForm } from "../../recipes/useRecipeForm";

/**
 * Violet head card of the create form, like the head card of the recipe page: title "Neues
 * Rezept", name (required), servings and time (both optional). Every error shows in the card.
 */
const props = defineProps<{ form: RecipeForm }>();
// The fields are refs of the form; binding them directly does not replace the prop.
const { name, servings, minutes } = props.form;
const { t } = useI18n();

const invalid = (field: string) =>
  props.form.errorFor(field) ? "true" : undefined;
</script>

<template>
  <header class="create-head" data-testid="recipe-head">
    <h1>{{ t("pages.recipeCreate.title") }}</h1>
    <div class="create-field">
      <label for="recipe-name">{{ t("recipes.form.name") }}</label>
      <input
        id="recipe-name"
        v-model="name"
        type="text"
        :maxlength="MAX_NAME_LENGTH"
        :placeholder="t('recipes.form.namePlaceholder')"
        :aria-invalid="invalid('name')"
        :aria-describedby="
          form.errorFor('name') ? 'recipe-name-error' : undefined
        "
      />
      <p
        v-if="form.errorFor('name')"
        id="recipe-name-error"
        role="alert"
        class="err"
      >
        {{ form.errorFor("name") }}
      </p>
    </div>
    <div class="create-numbers">
      <div class="create-field">
        <label for="recipe-servings">
          <span>{{ t("recipes.form.servings") }}</span>
          {{ " " }}
          <span class="opt">{{ t("recipes.form.optional") }}</span>
        </label>
        <input
          id="recipe-servings"
          v-model.number="servings"
          type="number"
          inputmode="numeric"
          min="1"
          max="99"
          :placeholder="t('recipes.form.servingsPlaceholder')"
          :aria-invalid="invalid('servings')"
          :aria-describedby="
            form.errorFor('servings') ? 'recipe-servings-error' : undefined
          "
        />
      </div>
      <div class="create-field">
        <label for="recipe-minutes">
          <span>{{ t("recipes.form.minutes") }}</span>
          {{ " " }}
          <span class="opt">{{ t("recipes.form.optional") }}</span>
        </label>
        <input
          id="recipe-minutes"
          v-model.number="minutes"
          type="number"
          inputmode="numeric"
          min="1"
          max="1440"
          :placeholder="t('recipes.form.minutesPlaceholder')"
          :aria-invalid="invalid('preparationMinutes')"
          :aria-describedby="
            form.errorFor('preparationMinutes')
              ? 'recipe-minutes-error'
              : undefined
          "
        />
      </div>
    </div>
    <p
      v-if="form.errorFor('servings')"
      id="recipe-servings-error"
      role="alert"
      class="err"
    >
      {{ form.errorFor("servings") }}
    </p>
    <p
      v-if="form.errorFor('preparationMinutes')"
      id="recipe-minutes-error"
      role="alert"
      class="err"
    >
      {{ form.errorFor("preparationMinutes") }}
    </p>
  </header>
</template>

<style scoped>
/* Same violet gradient card as the head card of the recipe page. */
.create-head {
  container-type: inline-size;
  padding: 18px 20px 20px;
  border: 1px solid transparent;
  border-radius: 16px;
  background: linear-gradient(
    to bottom right,
    var(--violet-dark),
    var(--violet-light)
  );
  color: #fff;
  box-shadow: 0 10px 28px rgb(74 50 112 / 35%);
}
.create-head h1 {
  margin: 0 0 var(--space-2);
  color: #fff;
  font-size: clamp(22px, 7vw, 30px);
  overflow-wrap: break-word;
}
.create-field {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.create-field label {
  margin: var(--space-2) 0 var(--space-1);
  color: #fff;
  font-size: 0.9375rem;
  font-weight: 800;
}
.opt {
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}
.create-field input {
  min-width: 0;
  min-height: 48px;
  margin: 0;
  border-radius: 12px;
  background: #fff;
}
/* Two columns; with large text they stack so the fields keep their room. */
.create-numbers {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
  align-items: end;
}
.create-numbers input {
  appearance: textfield;
}
.create-numbers input::-webkit-inner-spin-button,
.create-numbers input::-webkit-outer-spin-button {
  margin: 0;
  appearance: none;
}
/* Large text on a narrow card (em of the card's own text): servings and time stack. */
@container (max-width: 12em) {
  .create-numbers {
    grid-template-columns: minmax(0, 1fr);
  }
}
.err {
  margin: var(--space-2) 0 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: #fff;
}
</style>

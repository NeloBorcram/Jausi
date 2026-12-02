<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { errorText } from "../i18n";
import {
  useIngredientSuggestions,
  type Ingredient,
} from "./useIngredientSuggestions";

const emit = defineEmits<{ select: [ingredient: Ingredient] }>();
const { t } = useI18n();
const { query, suggestions, notInCatalog, failure, update, select, confirm } =
  useIngredientSuggestions({
    onSelect: (ingredient) => emit("select", ingredient),
  });

function onInput(event: Event): void {
  void update((event.target as HTMLInputElement).value);
}
</script>

<template>
  <div>
    <input :value="query" @input="onInput" @keydown.enter.prevent="confirm()" />
    <ul v-if="suggestions.length">
      <li v-for="ingredient in suggestions" :key="ingredient.id">
        <button type="button" @click="select(ingredient)">
          {{ ingredient.name }}
        </button>
      </li>
    </ul>
    <p v-if="notInCatalog">{{ t("ingredients.notInCatalog") }}</p>
    <p v-if="failure">{{ errorText(failure) }}</p>
  </div>
</template>

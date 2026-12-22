<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { FieldError } from "../../api/client";
import { alertText, fieldErrorText } from "../../i18n";
import type { Failure } from "../../recipes/failure";
import type { Recipe, RecipeInput } from "../../recipes/types";
import type { SaveResult } from "../../recipes/useSectionSave";
import PreparationField from "./PreparationField.vue";
import SectionActions from "./SectionActions.vue";

/**
 * Body of the preparation card in edit mode (#241): the numbered text field, saved on
 * its own.
 */
const props = defineProps<{
  recipe: Recipe;
  saving: boolean;
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
}>();
const emit = defineEmits<{ close: []; saved: []; dirty: [dirty: boolean] }>();
const { t } = useI18n();

const text = ref(props.recipe.instructions);
const errors = ref<FieldError[]>([]);
const failure = ref<Failure | null>(null);
const field = ref<InstanceType<typeof PreparationField> | null>(null);
const dirty = computed(() => text.value !== props.recipe.instructions);
watch(dirty, (value) => emit("dirty", value));
onMounted(() => field.value?.focus());

async function submit(): Promise<void> {
  errors.value = [];
  failure.value = null;
  const result = await props.save({ instructions: text.value });
  if (result.kind === "saved") {
    emit("saved");
    emit("close");
  } else if (result.kind === "fields") errors.value = result.errors;
  else if (result.kind === "failed") failure.value = result.failure;
}
</script>

<template>
  <form novalidate @submit.prevent="submit()">
    <PreparationField
      id="preparation-text"
      ref="field"
      v-model="text"
      :label="t('recipes.detail.instructions')"
      :invalid="!!errors.length"
      :error-id="errors.length ? 'preparation-text-error' : undefined"
    >
      <div v-if="errors.length" id="preparation-text-error">
        <p
          v-for="error in errors"
          :key="error.field"
          role="alert"
          class="edit-error"
        >
          {{ fieldErrorText(error) }}
        </p>
      </div>
    </PreparationField>
    <p v-if="alertText(failure, 'save')" role="alert" class="edit-error">
      {{ alertText(failure, "save") }}
    </p>
    <SectionActions :saving="saving" @cancel="emit('close')" />
  </form>
</template>

<style scoped>
.edit-error {
  margin: var(--space-2) 0 0;
}
</style>

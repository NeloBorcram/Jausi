<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  compareStarterVariant,
  starterCatalogMessages,
} from "../../recipes/starterCatalog";
import { splitSteps } from "../../recipes/steps";

const props = defineProps<{
  sourceId: string;
  variantId: string;
  pantryIds?: ReadonlySet<number> | null;
}>();
const { locale } = useI18n();
const open = ref(false);
function toggle(event: Event): void {
  open.value = (event.currentTarget as HTMLDetailsElement).open;
}
const messages = computed(() => starterCatalogMessages(locale.value));
const comparison = computed(() =>
  compareStarterVariant(
    props.sourceId,
    props.variantId,
    locale.value,
    props.pantryIds ?? null,
  ),
);
</script>

<template>
  <details v-if="comparison" class="variant-comparison" @toggle="toggle">
    <summary>{{ messages.variantCompare }}</summary>
    <template v-if="open">
      <p>{{ messages.variantCompareHint }}</p>
      <dl class="variant-differences">
        <template v-if="comparison.removed.length">
          <dt>{{ messages.variantRemoved }}</dt>
          <dd>{{ comparison.removed.map(({ name }) => name).join(", ") }}</dd>
        </template>
        <template v-if="comparison.added.length">
          <dt>{{ messages.variantAdded }}</dt>
          <dd>{{ comparison.added.map(({ name }) => name).join(", ") }}</dd>
        </template>
        <template v-if="comparison.quantityChanges.length">
          <dt>{{ messages.variantQuantities }}</dt>
          <dd
            v-for="change in comparison.quantityChanges"
            :key="change.variant.ingredientId"
          >
            {{
              `${change.variant.name}: ${change.source.quantity} → ${change.variant.quantity}`
            }}
          </dd>
        </template>
      </dl>
      <template v-if="pantryIds !== undefined">
        <p v-if="comparison.sourceMissingCount === null">
          {{ messages.pantryUnknown }}
        </p>
        <template v-else>
          <p>{{ messages.pantryHint }}</p>
          <dl class="variant-pantry">
            <dt>{{ comparison.source.name }}</dt>
            <dd>
              {{
                comparison.sourceMissingCount === 0
                  ? messages.pantryAll
                  : `${messages.pantryMissing}: ${comparison.sourceMissingCount}`
              }}
            </dd>
            <dd v-if="comparison.sourceMissingIngredients.length">
              {{
                comparison.sourceMissingIngredients
                  .map(({ name }) => name)
                  .join(", ")
              }}
            </dd>
            <dt>{{ comparison.variant.name }}</dt>
            <dd>
              {{
                comparison.variantMissingCount === 0
                  ? messages.pantryAll
                  : `${messages.pantryMissing}: ${comparison.variantMissingCount}`
              }}
            </dd>
            <dd v-if="comparison.variantMissingIngredients.length">
              {{
                comparison.variantMissingIngredients
                  .map(({ name }) => name)
                  .join(", ")
              }}
            </dd>
          </dl>
        </template>
      </template>
      <p class="variant-meta">
        {{ comparison.variant.minutes }} {{ messages.minutes }} {{ " · " }}
        {{ comparison.variant.servings }} {{ messages.servings }}
      </p>
      <p class="variant-section-label">{{ messages.variantFullRecipe }}</p>
      <ul>
        <li
          v-for="line in comparison.variant.ingredients"
          :key="line.ingredientId"
        >
          {{ line.quantity }} {{ line.name }}
        </li>
      </ul>
      <p class="variant-section-label">{{ messages.variantPreparation }}</p>
      <ol>
        <li
          v-for="(step, index) in splitSteps(comparison.variant.instructions)"
          :key="index"
        >
          {{ step }}
        </li>
      </ol>
      <p>{{ messages.dietHint }}</p>
      <p>{{ messages.ingredientHint }}</p>
      <RouterLink
        class="variant-review"
        :to="{
          name: 'recipe-create',
          query: { starter: comparison.variant.id },
        }"
      >
        {{ messages.variantReview }}
      </RouterLink>
    </template>
  </details>
</template>

<style scoped>
.variant-comparison {
  min-width: 0;
  margin-block: var(--space-2);
  padding-inline-start: var(--space-2);
  border-inline-start: 2px solid currentColor;
  overflow-wrap: anywhere;
}
.variant-comparison :is(summary, .variant-review) {
  min-height: 44px;
  align-content: center;
  font-weight: 600;
}
.variant-comparison summary {
  cursor: pointer;
}
.variant-comparison p,
.variant-comparison dl,
.variant-comparison ul,
.variant-comparison ol {
  margin-block: var(--space-2);
}
.variant-comparison dt,
.variant-section-label,
.variant-meta {
  font-weight: 600;
}
.variant-comparison dd {
  margin-inline-start: 0;
  margin-block-end: var(--space-2);
}
.variant-comparison :is(ul, ol) {
  padding-inline-start: 1.3em;
}
.variant-review {
  display: inline-flex;
  align-items: center;
}
</style>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { useSession, sessionRevision } from "../../account/useSession";
import { useExperiencePathHints } from "../../account/experiencePaths";
import { captureSessionScope } from "../../account/sessionScope";
import { loadPantry } from "../../pantry/loadPantry";
import { writesBlocked } from "../../offline/offlineStatus";
import { starterRecipe } from "../../recipes/starterCatalog";
import StarterMealControls from "./StarterMealControls.vue";
import NotFoundCard from "../../components/NotFoundCard.vue";

const route = useRoute();
const { t, locale } = useI18n();
const session = useSession();
const { visible } = useExperiencePathHints();
const recipe = computed(() => starterRecipe(route.params.id, locale.value));
const pantryIds = ref<ReadonlySet<number> | null>(null);
const canMatch = computed(
  () =>
    session.state.value === "signedIn" &&
    visible("starter-catalog") &&
    visible("starter-pantry-matching") &&
    !writesBlocked.value &&
    !!recipe.value,
);
let generation = 0;
async function refreshPantry() {
  const run = ++generation;
  pantryIds.value = null;
  if (!canMatch.value) return;
  const current = captureSessionScope();
  const loaded = await loadPantry();
  if (run !== generation || !current() || !canMatch.value) return;
  if (!loaded.failure && loaded.savedAt === null) {
    pantryIds.value = new Set(
      loaded.data
        .filter((line) => !line.usedUp)
        .map((line) => line.ingredientId),
    );
  }
}
onMounted(() => void refreshPantry());
watch(
  [canMatch, sessionRevision, session.accountId],
  () => void refreshPantry(),
  { flush: "sync" },
);
onUnmounted(() => {
  generation++;
});
</script>

<template>
  <StarterMealControls
    v-if="recipe && visible('starter-catalog')"
    :key="recipe.id"
    :recipe="recipe"
    :pantry-ids="pantryIds"
    :variants-enabled="visible('starter-variants')"
    :meal-enabled="visible('shopping-list')"
    :can-copy="!writesBlocked"
  />
  <NotFoundCard
    v-else
    :title="t('recipes.detail.notFound')"
    :text="t('recipes.detail.notFoundText')"
    :to="{ name: 'archive', query: { discover: '1' } }"
    :button-label="t('recipes.detail.toArchive')"
  />
</template>

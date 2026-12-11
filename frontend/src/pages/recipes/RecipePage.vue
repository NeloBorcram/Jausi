<script setup lang="ts">
import OfflineHint from "../../offline/OfflineHint.vue";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText } from "../../i18n";
import { useRecipeMatching } from "../../matching/useMatching";
import { setNotice } from "../../notice";
import {
  onReconnect,
  useOfflineCopy,
  writesBlocked,
} from "../../offline/offlineStatus";
import { useRecipeDetail } from "../../recipes/useRecipeDetail";

const { t, locale } = useI18n();
const router = useRouter();
const id = Number(useRoute().params.id);
const {
  recipe,
  failure,
  offlineSince,
  confirmingDelete,
  deleteUnsent,
  load,
  askDelete,
  cancelDelete,
  confirmDelete,
} = useRecipeDetail(id);
const matching = useRecipeMatching(id);
const toEdit = { name: "recipe-edit", params: { id } };
// Recipe or pantry comes from the local copy: show its time, allow no changes (US-30).
const shownSince = computed(
  () => offlineSince.value ?? matching.offlineSince.value,
);
useOfflineCopy(() => shownSince.value);
// One message at most for the loads.
const alert = computed(() =>
  alertText(failure.value ?? matching.failure.value),
);
// A recipe that does not exist (or belongs to another account) gets its own view.
const notFound = computed(
  () =>
    failure.value?.kind === "error" && failure.value.error.code === "NOT_FOUND",
);
async function loadAll(): Promise<void> {
  await Promise.all([load(), matching.load()]);
}
onMounted(loadAll);
// Catalog names come in the UI language: reload them after a language switch (#180).
watch(locale, () => void loadAll());
// Back online: reload, so the banner and the recipe follow the connection (US-30).
onUnmounted(onReconnect(loadAll));

function markClass(ingredientId: number): string[] {
  return ["mark", isMissing(ingredientId) ? "mark-missing" : "mark-ok"];
}

function markText(ingredientId: number): string {
  return t(
    isMissing(ingredientId)
      ? "recipes.detail.ingredientMissing"
      : "recipes.detail.ingredientPresent",
  );
}

function isMissing(ingredientId: number): boolean {
  return (
    matching.matched.value?.missingIngredients.some(
      (item) => item.ingredientId === ingredientId,
    ) ?? false
  );
}

// The delete question takes the focus, on the harmless answer (#100).
const cancelButton = ref<HTMLButtonElement | null>(null);
watch(cancelButton, (button) => button?.focus());

// Closing the question without deleting returns the focus to the button that opened it.
const deleteButton = ref<HTMLButtonElement | null>(null);
async function closeQuestion(): Promise<void> {
  cancelDelete();
  await nextTick();
  deleteButton.value?.focus();
}

async function remove(): Promise<void> {
  if (!(await confirmDelete())) return;
  setNotice("recipes.delete.done");
  await router.push({ name: "archive" });
}
</script>

<template>
  <template v-if="notFound">
    <h1>{{ t("recipes.detail.notFound") }}</h1>
    <p>{{ t("recipes.detail.notFoundText") }}</p>
    <p>
      <RouterLink :to="{ name: 'archive' }">{{
        t("recipes.detail.toArchive")
      }}</RouterLink>
    </p>
  </template>
  <template v-else>
    <p v-if="alert" role="alert">{{ alert }}</p>
    <p>
      <RouterLink :to="{ name: 'archive' }">{{
        t("recipes.detail.back")
      }}</RouterLink>
    </p>
    <template v-if="failure?.kind === 'offline' && !recipe">
      <p>{{ t("offline.nothingStored") }}</p>
      <p>
        <button type="button" @click="loadAll">{{ t("status.retry") }}</button>
      </p>
    </template>
    <template v-if="recipe">
      <h1>{{ recipe.name }}</h1>
      <template v-if="matching.matched.value?.missingCount != null">
        <p v-if="matching.allPresent.value" class="summary summary-ok">
          {{ t("matching.allPresentSummary") }}
        </p>
        <p v-else class="summary summary-missing">
          {{
            t("matching.missingSummary", {
              count: matching.matched.value.missingCount,
            })
          }}
        </p>
      </template>
      <div class="surface">
        <h2>{{ t("recipes.detail.ingredients") }}</h2>
        <ul class="ingredients">
          <li v-for="line in recipe.ingredients" :key="line.ingredientId">
            <span :class="['quantity', { 'quantity-none': !line.quantity }]">{{
              line.quantity || t("recipes.detail.noQuantity")
            }}</span>
            <span class="ingredient-name">{{ line.name }}</span>
            <template v-if="matching.matched.value?.missingCount != null">
              <span :class="markClass(line.ingredientId)">{{
                markText(line.ingredientId)
              }}</span>
            </template>
          </li>
        </ul>
        <h2>{{ t("recipes.detail.instructions") }}</h2>
        <p class="recipe-instructions">{{ recipe.instructions }}</p>
      </div>
      <OfflineHint v-if="writesBlocked">
        {{ t("offline.recipeBlocked") }}
      </OfflineHint>
      <div v-else-if="!confirmingDelete" class="actions">
        <RouterLink class="action-primary" :to="toEdit">{{
          t("recipes.detail.edit")
        }}</RouterLink>
        <button
          ref="deleteButton"
          type="button"
          class="destructive"
          @click="askDelete()"
        >
          {{ t("recipes.detail.delete") }}
        </button>
      </div>
      <div
        v-else
        role="alertdialog"
        aria-labelledby="delete-question"
        @keydown.esc="closeQuestion()"
      >
        <p id="delete-question">{{ t("recipes.delete.confirm") }}</p>
        <p class="actions">
          <button type="button" class="destructive" @click="remove()">
            {{ t("recipes.delete.yes") }}
          </button>
          <button ref="cancelButton" type="button" @click="closeQuestion()">
            {{ t("recipes.delete.no") }}
          </button>
        </p>
      </div>
      <WriteAlert v-if="deleteUnsent">
        {{ alertText({ kind: "offline" }, "delete") }}
      </WriteAlert>
    </template>
  </template>
</template>

<style scoped>
/* Keep the line breaks of the instructions (US-05 AK 2). */
.recipe-instructions {
  white-space: pre-wrap;
}
.summary {
  display: inline-block;
  padding: 0.2rem 0.8rem;
  border-radius: 1rem;
  font-weight: 700;
}
.summary-ok {
  background: #e3f1cc;
  color: #2f5a0a;
}
.summary-missing {
  background: #fbe3c7;
  color: #5a3300;
}
.ingredients {
  padding: 0;
  list-style: none;
}
/* A fixed quantity column, so quantities and names start at the same edge in every row. */
.ingredients li {
  display: grid;
  grid-template-columns: min(7rem, 33%) minmax(0, 1fr) auto;
  align-items: baseline;
  gap: min(var(--space-3), 3vw);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--border);
}
.quantity,
.ingredient-name {
  min-width: 0;
  overflow-wrap: anywhere;
  hyphens: auto;
}
.quantity {
  font-weight: 700;
}
.quantity-none {
  color: var(--text-muted);
}
.mark {
  font-weight: 700;
}
.mark-ok {
  color: #2f5a0a;
}
.mark-missing {
  color: var(--danger);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
  margin: var(--space-3) 0;
}
.action-primary {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 var(--space-3);
  border-radius: var(--radius);
  background: var(--violet);
  color: #fff;
  font-weight: 700;
  text-decoration: none;
}
.destructive {
  margin: 0;
  border-color: var(--danger);
  color: var(--danger);
}
</style>

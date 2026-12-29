<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppIcon from "../../components/AppIcon.vue";
defineProps<{ disabled: boolean; sharedAvailable: boolean }>();
const pantry = defineModel<"PERSONAL" | "HOUSEHOLD">({ required: true });
defineEmits<{ finish: [] }>();
const { t } = useI18n();
</script>
<template>
  <div class="finish-action">
    <label v-if="sharedAvailable" class="pantry-destination">
      {{ t("shopping.finishDestination") }}
      <select v-model="pantry" :disabled="disabled">
        <option value="PERSONAL">{{ t("household.personalPantry") }}</option>
        <option value="HOUSEHOLD">{{ t("household.sharedPantry") }}</option>
      </select>
    </label>
    <button
      type="button"
      class="finish-shopping"
      :disabled="disabled"
      @click="$emit('finish')"
    >
      <AppIcon name="check" :size="18" /> {{ t("shopping.finish") }}
    </button>
    <p class="finish-hint">
      {{
        t(
          pantry === "HOUSEHOLD"
            ? "shopping.finishSharedHint"
            : "shopping.finishHint",
        )
      }}
    </p>
  </div>
</template>
<style scoped>
.finish-action {
  display: grid;
  gap: var(--space-1);
}
.finish-shopping {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  margin: 0;
}
.finish-hint {
  font-size: 0.85rem;
  color: var(--text-muted);
  margin: 0;
}
.pantry-destination {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.pantry-destination select {
  min-height: 44px;
}
</style>

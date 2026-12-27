<script setup lang="ts">
import { useI18n } from "vue-i18n";
import type {
  BoughtPlacement,
  ShoppingOrder,
} from "../../shopping/shoppingDisplay";
const { t } = useI18n();
const order = defineModel<ShoppingOrder>("order", { required: true });
const placement = defineModel<BoughtPlacement>("placement", { required: true });
</script>
<template>
  <details class="display-options">
    <summary>{{ t("shopping.display.title") }}</summary>
    <div>
      <label
        >{{ t("shopping.display.order") }}
        <select v-model="order">
          <option value="added">{{ t("shopping.display.added") }}</option>
          <option value="alphabetical">
            {{ t("shopping.display.alphabetical") }}
          </option>
          <option value="category">{{ t("shopping.display.category") }}</option>
        </select>
      </label>
      <label
        >{{ t("shopping.display.boughtPlacement") }}
        <select v-model="placement">
          <option value="end">{{ t("shopping.display.end") }}</option>
          <option v-if="order === 'category'" value="category">
            {{ t("shopping.display.inCategory") }}
          </option>
          <option value="collapsed">
            {{ t("shopping.display.collapsed") }}
          </option>
        </select>
      </label>
    </div>
  </details>
</template>
<style scoped>
.display-options summary {
  cursor: pointer;
  min-height: 44px;
  align-content: center;
  font-weight: 600;
}
.display-options div {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: 8px;
  padding-bottom: 8px;
}
.display-options label {
  display: grid;
  gap: 4px;
}
.display-options select {
  min-height: 44px;
  width: 100%;
}
</style>

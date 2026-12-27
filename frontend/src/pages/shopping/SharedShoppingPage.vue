<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { useGuestShopping, type GuestItem } from "../../shopping/guestShopping";
import { categoryKeys, unitKeys } from "../../shopping/types";

import {
  displayGroups,
  useShoppingDisplay,
} from "../../shopping/shoppingDisplay";
import ShoppingDisplayOptions from "./ShoppingDisplayOptions.vue";

const { t, locale } = useI18n();
const route = useRoute();
const guest = useGuestShopping(
  () => route.hash,
  () => locale.value,
);
const { list, busy, failure, checked, remaining } = guest;
const failureMessages = {
  unavailable: "shopping.guest.unavailable",
  network: "shopping.guest.network",
  conflict: "shopping.guest.conflict",
} as const;
const { order, placement } = useShoppingDisplay("guest");
const groups = computed(() =>
  displayGroups(
    [...remaining.value, ...checked.value],
    order.value,
    placement.value,
    locale.value,
  ),
);
function quantity(row: GuestItem): string {
  const format = (n: number) =>
    new Intl.NumberFormat(locale.value, {
      maximumFractionDigits: 3,
    }).format(n);
  const measure = (n: number) => {
    const large = n >= 1000 && (row.unit === "G" || row.unit === "ML");
    const unit = large ? (row.unit === "G" ? "KG" : "L") : row.unit;
    return format(large ? n / 1000 : n) + (unit ? " " + t(unitKeys[unit]) : "");
  };
  if (row.packages !== null && row.packSize !== null) {
    return t("shopping.packages", {
      count: format(row.packages),
      size: measure(row.packSize),
      number: row.packages,
    });
  }
  if (row.missingAmount !== null) return measure(row.missingAmount);
  return row.quantityText ?? "";
}

function refreshVisible(): void {
  if (
    failure.value !== "unavailable" &&
    document.visibilityState === "visible" &&
    navigator.onLine !== false
  )
    void guest.load();
}
function offline(): void {
  guest.clear();
}
let timer: ReturnType<typeof setInterval> | undefined;
watch([() => route.hash, locale], () => void guest.load());
onMounted(() => {
  void guest.load();
  timer = setInterval(refreshVisible, 8000);
  document.addEventListener("visibilitychange", refreshVisible);
  window.addEventListener("online", refreshVisible);
  window.addEventListener("offline", offline);
});
onUnmounted(() => {
  clearInterval(timer);
  document.removeEventListener("visibilitychange", refreshVisible);
  window.removeEventListener("online", refreshVisible);
  window.removeEventListener("offline", offline);
});
</script>

<template>
  <div class="guest-shopping">
    <header>
      <h1>{{ t("shopping.guest.title") }}</h1>
      <p>{{ t("shopping.guest.hint") }}</p>
    </header>
    <p v-if="busy && !list" role="status">{{ t("status.loading") }}</p>
    <div v-if="failure" class="surface" role="alert">
      <p>{{ t(failureMessages[failure]) }}</p>
      <button
        class="btn-secondary"
        type="button"
        :disabled="busy"
        @click="guest.load"
      >
        {{ t("shopping.reload") }}
      </button>
    </div>
    <template v-if="list">
      <div class="guest-progress surface">
        <strong>{{
          t("shopping.remaining", { count: remaining.length })
        }}</strong>
        <button
          class="btn-secondary"
          type="button"
          :disabled="busy"
          @click="guest.load"
        >
          {{ t("shopping.reload") }}
        </button>
        <progress
          v-if="list.items.length"
          :value="checked.length"
          :max="list.items.length"
          :aria-label="
            t('shopping.progressLabel', {
              bought: checked.length,
              total: list.items.length,
            })
          "
        />
      </div>
      <p v-if="!remaining.length" role="status">
        {{ t("shopping.guest.allDone") }}
      </p>
      <div class="surface">
        <ShoppingDisplayOptions
          v-model:order="order"
          v-model:placement="placement"
        />
        <component
          :is="group.collapsed ? 'details' : 'section'"
          v-for="group in groups"
          :key="group.key"
          class="guest-category"
        >
          <component
            :is="group.collapsed ? 'summary' : 'h2'"
            v-if="group.category || group.bought"
          >
            {{
              group.bought
                ? t("shopping.bought")
                : t(categoryKeys[group.category!])
            }}
          </component>
          <ul>
            <li v-for="item in group.items" :key="item.id">
              <label
                class="guest-item"
                :class="{ 'guest-item--checked': item.checked }"
              >
                <input
                  type="checkbox"
                  :checked="item.checked"
                  :disabled="busy || !!item.received"
                  :aria-label="
                    t(item.checked ? 'shopping.uncheck' : 'shopping.check', {
                      name: item.name,
                    })
                  "
                  @click.prevent="guest.check(item.id, !item.checked)"
                />
                <span
                  ><strong>{{ item.name }}</strong
                  ><small>{{ quantity(item) }}</small></span
                >
              </label>
            </li>
          </ul>
        </component>
      </div>
    </template>
    <p v-else-if="!busy && !failure" role="status">
      {{ t("shopping.offline") }}
    </p>
  </div>
</template>

<style scoped>
.guest-shopping {
  display: grid;
  width: min(100%, 38rem);
  margin-inline: auto;
  gap: var(--space-3);
}
.guest-shopping header p {
  color: var(--text-muted);
}
.guest-shopping h1,
.guest-shopping h2,
.guest-shopping p {
  margin: 0;
  overflow-wrap: anywhere;
}
.guest-shopping .surface {
  padding: var(--space-3);
  display: grid;
  gap: var(--space-2);
}
.guest-progress {
  grid-template-columns: 1fr auto;
  align-items: center;
}
.guest-progress progress {
  grid-column: 1 / -1;
  width: 100%;
}
.guest-category + .guest-category {
  border-top: 1px solid var(--border);
  padding-top: 4px;
}
.guest-category h2 {
  font-size: 1rem;
}
.guest-category summary {
  min-height: 44px;
  align-content: center;
  cursor: pointer;
  font-weight: 600;
}
.guest-shopping ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
.guest-item {
  display: flex;
  gap: 12px;
  min-height: 52px;
  align-items: center;
  cursor: pointer;
  border-top: 1px solid var(--border);
}
.guest-item input {
  width: 1.4rem;
  height: 1.4rem;
  flex: 0 0 auto;
  accent-color: var(--accent);
}
.guest-item span {
  min-width: 0;
  display: grid;
  gap: 2px;
  overflow-wrap: anywhere;
}
.guest-item small {
  color: var(--text-muted);
}
.guest-item--checked strong {
  text-decoration: line-through;
  color: var(--text-muted);
}
</style>

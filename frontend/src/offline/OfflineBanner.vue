<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { bannerSince, writesBlocked } from "./offlineStatus";

/**
 * US-30: the single status banner while offline. With a local copy it names the time of the
 * copy, otherwise it says that there is no connection; both say that nothing can be changed.
 */
const { t, locale } = useI18n();
const time = computed(() =>
  bannerSince.value === null
    ? ""
    : new Intl.DateTimeFormat(locale.value, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(bannerSince.value),
);
</script>

<template>
  <div v-if="writesBlocked" class="offline" role="status">
    <p v-if="bannerSince">{{ t("offline.since", { time }) }}</p>
    <p v-else>{{ t("status.offline") }}</p>
    <p>{{ t("offline.readOnly") }}</p>
  </div>
</template>

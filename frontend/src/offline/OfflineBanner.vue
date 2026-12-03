<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

/** US-30: shown while a page displays the local copy instead of live data. */
const props = defineProps<{ since: Date | null }>();

const { t, locale } = useI18n();
const time = computed(() =>
  props.since === null
    ? ""
    : new Intl.DateTimeFormat(locale.value, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(props.since),
);
</script>

<template>
  <div v-if="since" role="status">
    <p>{{ t("offline.since", { time }) }}</p>
    <p>{{ t("offline.readOnly") }}</p>
  </div>
</template>

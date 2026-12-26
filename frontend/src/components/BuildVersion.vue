<script setup lang="ts">
import { useI18n } from "vue-i18n";
import de from "../i18n/build-version/de.json";
import en from "../i18n/build-version/en.json";

const { t: buildText } = useI18n({ useScope: "local", messages: { de, en } });
const version = __JAUSI_VERSION__;
const revision = __JAUSI_REVISION__;
</script>

<template>
  <small class="build-version">{{
    buildText("version", {
      version,
      revision: revision ?? buildText("localBuild"),
    })
  }}</small>
</template>

<style scoped>
.build-version {
  display: block;
  margin-top: var(--space-1);
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
</style>

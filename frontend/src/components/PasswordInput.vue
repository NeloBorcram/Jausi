<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

// Password field with a "show password" toggle (GOV.UK password input pattern).
// Attributes (id, name, autocomplete, aria-*) go to the <input>.
defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const model = defineModel<string>({ required: true });
const shown = ref(false);

// Called by the form after a submit so the password is hidden again.
defineExpose({
  hide: () => {
    shown.value = false;
  },
});
</script>

<template>
  <span class="password-input">
    <input
      v-bind="$attrs"
      v-model="model"
      :type="shown ? 'text' : 'password'"
    />
    <button
      type="button"
      class="password-toggle"
      :aria-pressed="shown ? 'true' : 'false'"
      @click="shown = !shown"
    >
      {{ t(shown ? "account.hidePassword" : "account.showPassword") }}
    </button>
  </span>
</template>

<style scoped>
.password-input {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
}
.password-input input {
  flex: 1 1 12rem;
  min-width: 0;
  width: auto;
}
.password-toggle {
  flex: 0 0 auto;
  min-width: 44px;
  margin: 0.3rem 0;
}
</style>

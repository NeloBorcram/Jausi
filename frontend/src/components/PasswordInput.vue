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
      :aria-label="t(shown ? 'account.hidePassword' : 'account.showPassword')"
      :aria-pressed="shown ? 'true' : 'false'"
      @click="shown = !shown"
    >
      <!-- Eye while hidden, crossed-out eye while shown. -->
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        <path v-if="shown" d="M4 4l16 16" />
      </svg>
    </button>
  </span>
</template>

<style scoped>
/* The toggle sits inside the field on the right; the field keeps room for it. */
.password-input {
  position: relative;
  display: block;
}
.password-input input {
  padding-right: 3rem;
}
.password-toggle {
  position: absolute;
  top: 50%;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  min-width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--violet-dark);
  transform: translateY(-50%);
}
.password-toggle:hover:not(:disabled) {
  background: var(--border);
}
/* Ring inside the field, so it is not cut off and does not cover the hint below. */
.password-toggle:focus-visible {
  outline-offset: -3px;
}
</style>

<script setup lang="ts">
import { ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useSession } from "../../account/useSession";
import { errorText } from "../../i18n";

const { t } = useI18n();
const router = useRouter();
const session = useSession();

const email = ref("");
const password = ref("");
const fieldErrors = ref<Record<string, string>>({});
const formError = ref("");
const busy = ref(false);

async function submit(): Promise<void> {
  busy.value = true;
  fieldErrors.value = {};
  formError.value = "";
  const outcome = await session.register(email.value, password.value);
  busy.value = false;
  if (outcome.ok) {
    await router.push({ name: "pantry" });
  } else if (outcome.kind === "offline") {
    // A missing connection is already told by the offline badge.
    return;
  } else if (Object.keys(outcome.fields).length > 0) {
    fieldErrors.value = outcome.fields;
  } else {
    formError.value = errorText({
      kind: "error",
      error: { code: outcome.code, fields: [] },
    });
  }
}
</script>

<template>
  <h1>{{ t("pages.register.title") }}</h1>
  <form novalidate @submit.prevent="submit">
    <p v-if="formError" role="alert">{{ formError }}</p>
    <p>
      <label for="register-email">{{ t("account.email") }}</label>
      <input
        id="register-email"
        v-model="email"
        type="email"
        name="email"
        autocomplete="email"
        required
        :aria-invalid="fieldErrors.email ? 'true' : undefined"
        :aria-describedby="
          fieldErrors.email ? 'register-email-error' : undefined
        "
      />
      <span v-if="fieldErrors.email" id="register-email-error" role="alert">
        {{
          fieldErrors.email === "DUPLICATE"
            ? t("account.emailTaken")
            : t(`errors.reason.${fieldErrors.email}`)
        }}
      </span>
    </p>
    <p>
      <label for="register-password">{{ t("account.password") }}</label>
      <input
        id="register-password"
        v-model="password"
        type="password"
        name="password"
        autocomplete="new-password"
        minlength="8"
        required
        aria-describedby="register-password-hint register-password-error"
        :aria-invalid="fieldErrors.password ? 'true' : undefined"
      />
      <small id="register-password-hint">{{ t("account.passwordHint") }}</small>
      <span
        v-if="fieldErrors.password"
        id="register-password-error"
        role="alert"
      >
        {{ t(`errors.reason.${fieldErrors.password}`) }}
      </span>
    </p>
    <p>
      <RouterLink :to="{ name: 'privacy' }">
        {{ t("pages.register.privacyLink") }}
      </RouterLink>
    </p>
    <button type="submit" :disabled="busy">{{ t("account.register") }}</button>
  </form>
  <p>
    <RouterLink :to="{ name: 'login' }">
      {{ t("pages.register.hasAccount") }}
    </RouterLink>
  </p>
</template>

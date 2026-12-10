<script setup lang="ts">
import { ref, useTemplateRef } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { afterLoginTarget } from "../../account/returnTo";
import { useSession } from "../../account/useSession";
import PasswordInput from "../../components/PasswordInput.vue";
import LanguageSwitch from "../../components/LanguageSwitch.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText, errorText } from "../../i18n";
import { takeNotice } from "../../notice";
import { useFailedUntilReconnect } from "../../offline/offlineStatus";

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
// Set when a request answered 401 after the session had expired (see main.ts).
const expired = route.query.expired === "1";
const session = useSession();
const notice = takeNotice();

const email = ref("");
const password = ref("");
const fieldErrors = ref<{ email?: "REQUIRED"; password?: "REQUIRED" }>({});
const formError = ref("");
const busy = ref(false);
const passwordField = useTemplateRef("passwordField");
const unsent = useFailedUntilReconnect();

async function submit(): Promise<void> {
  fieldErrors.value = {};
  formError.value = "";
  unsent.value = false;
  // Empty fields are reported here; the server is only asked with both filled (#102).
  if (email.value === "") fieldErrors.value.email = "REQUIRED";
  if (password.value === "") fieldErrors.value.password = "REQUIRED";
  if (Object.keys(fieldErrors.value).length > 0) return;
  busy.value = true;
  const outcome = await session.login(email.value, password.value);
  busy.value = false;
  passwordField.value?.hide();
  if (outcome.ok) {
    await router.push(afterLoginTarget(route.query));
  } else if (outcome.kind === "offline") {
    unsent.value = true;
  } else {
    // One generic message for every failure; it never names a field (US-24 AK 2).
    formError.value = errorText({
      kind: "error",
      error: { code: outcome.code, fields: [] },
    });
  }
}
</script>

<template>
  <h1>{{ t("pages.login.title") }}</h1>
  <p v-if="notice" role="status">{{ t(notice) }}</p>
  <p v-if="expired" role="status">{{ t("pages.login.expired") }}</p>
  <form novalidate @submit.prevent="submit">
    <p v-if="formError" role="alert">{{ formError }}</p>
    <p>
      <label for="login-email">{{ t("account.email") }}</label>
      <input
        id="login-email"
        v-model="email"
        type="email"
        name="email"
        autocomplete="username"
        required
        :aria-invalid="fieldErrors.email ? 'true' : undefined"
        :aria-describedby="fieldErrors.email ? 'login-email-error' : undefined"
      />
      <span v-if="fieldErrors.email" id="login-email-error" role="alert">
        {{ t(`errors.reason.${fieldErrors.email}`) }}
      </span>
    </p>
    <p>
      <label for="login-password">{{ t("account.password") }}</label>
      <PasswordInput
        id="login-password"
        ref="passwordField"
        v-model="password"
        name="password"
        autocomplete="current-password"
        required
        :aria-invalid="fieldErrors.password ? 'true' : undefined"
        :aria-describedby="
          fieldErrors.password ? 'login-password-error' : undefined
        "
      />
      <span v-if="fieldErrors.password" id="login-password-error" role="alert">
        {{ t(`errors.reason.${fieldErrors.password}`) }}
      </span>
    </p>
    <button type="submit" :disabled="busy">{{ t("account.login") }}</button>
    <WriteAlert v-if="unsent">
      {{ alertText({ kind: "offline" }, "login") }}
    </WriteAlert>
  </form>
  <p>
    <RouterLink :to="{ name: 'register' }">
      {{ t("pages.login.noAccount") }}
    </RouterLink>
  </p>
  <LanguageSwitch />
</template>

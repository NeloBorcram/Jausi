<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import mascotUrl from "../../assets/moehrchen-tasche.webp";
import { afterLoginTarget } from "../../account/returnTo";
import { takeLoginFocus } from "../../account/signOut";
import { identityLoginUrl, useIdentity } from "../../account/useIdentity";
import { useSession } from "../../account/useSession";
import AppIcon from "../../components/AppIcon.vue";
import PasswordInput from "../../components/PasswordInput.vue";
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
const { options } = useIdentity();
const notice = takeNotice();

const email = ref("");
const password = ref("");
const fieldErrors = ref<{ email?: "REQUIRED"; password?: "REQUIRED" }>({});
const formError = ref("");
const busy = ref(false);
const passwordField = useTemplateRef("passwordField");
const emailField = useTemplateRef<HTMLInputElement>("emailField");
// After signing out, the focus starts at the form (#173).
onMounted(() => {
  if (takeLoginFocus()) emailField.value?.focus();
});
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
  <div class="auth-welcome">
    <!-- Decorative: the heading below says what the page is. -->
    <img class="auth-mascot" :src="mascotUrl" alt="" width="320" height="320" />
    <p class="auth-kicker">{{ t("pages.login.welcome") }}</p>
    <h1 id="login-title">{{ t("pages.login.title") }}</h1>
    <p class="auth-subtitle">{{ t("pages.login.subtitle") }}</p>
  </div>
  <p v-if="notice || expired" role="status" class="auth-notice">
    <span class="ui-tile auth-notice-tile">
      <AppIcon name="log-out" :size="22" />
    </span>
    <span>{{ notice ? t(notice) : t("pages.login.expired") }}</span>
  </p>
  <section v-if="options?.enabled" class="surface auth-card">
    <p v-if="route.query.identityError === '1'" role="alert">
      {{ t("identity.loginFailed") }}
    </p>
    <p>{{ t("identity.loginHint") }}</p>
    <p>
      <a :href="identityLoginUrl">{{ t("identity.login") }}</a>
    </p>
  </section>
  <form
    class="surface auth-card"
    aria-labelledby="login-title"
    novalidate
    @submit.prevent="submit"
  >
    <p v-if="options?.enabled">{{ t("identity.legacyLogin") }}</p>
    <p v-if="formError" role="alert">{{ formError }}</p>
    <p>
      <label for="login-email">{{ t("account.email") }}</label>
      <input
        id="login-email"
        ref="emailField"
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
  <p class="auth-switch">
    <RouterLink :to="{ name: 'register' }">
      {{ t("pages.login.noAccount") }}
    </RouterLink>
  </p>
</template>

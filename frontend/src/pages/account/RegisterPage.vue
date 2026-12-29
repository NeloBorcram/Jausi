<script setup lang="ts">
import { ref, useTemplateRef } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { afterLoginTarget } from "../../account/returnTo";
import { useI18n } from "vue-i18n";
import mascotUrl from "../../assets/moehrchen-tasche.webp";
import { identityLoginUrl, useIdentity } from "../../account/useIdentity";
import { prepareIdentitySignIn, useSession } from "../../account/useSession";
import PasswordInput from "../../components/PasswordInput.vue";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText, errorText } from "../../i18n";
import { useFailedUntilReconnect } from "../../offline/offlineStatus";

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const session = useSession();
const { options } = useIdentity();

const email = ref("");
const password = ref("");
const fieldErrors = ref<Record<string, string>>({});
const formError = ref("");
const busy = ref(false);
const passwordField = useTemplateRef("passwordField");
const unsent = useFailedUntilReconnect();

async function enterIdentity(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  formError.value = "";
  try {
    // Registration uses the same identity entry point as login. Do not leave a
    // pending logout that could end the newly created session on return.
    if (!(await prepareIdentitySignIn())) {
      formError.value = t("account.logoutFailed");
      return;
    }
    window.location.assign(identityLoginUrl);
  } finally {
    busy.value = false;
  }
}

async function submit(): Promise<void> {
  busy.value = true;
  fieldErrors.value = {};
  formError.value = "";
  unsent.value = false;
  const outcome = await session.register(email.value, password.value);
  busy.value = false;
  passwordField.value?.hide();
  if (outcome.ok) {
    await router.push(afterLoginTarget(route.query));
  } else if (outcome.kind === "offline") {
    unsent.value = true;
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
  <div class="auth-welcome">
    <!-- Decorative: the heading below says what the page is. -->
    <img class="auth-mascot" :src="mascotUrl" alt="" width="320" height="320" />
    <p class="auth-kicker">{{ t("pages.register.welcome") }}</p>
    <h1 id="register-title">{{ t("pages.register.title") }}</h1>
    <p class="auth-subtitle">{{ t("pages.register.subtitle") }}</p>
  </div>
  <section v-if="options?.enabled" class="surface auth-card">
    <p>{{ t("identity.registerHint") }}</p>
    <p v-if="formError" role="alert">{{ formError }}</p>
    <p>
      <RouterLink :to="{ name: 'privacy' }">{{
        t("pages.register.privacyLink")
      }}</RouterLink>
    </p>
    <p>
      <button type="button" :disabled="busy" @click="enterIdentity">
        {{ t("identity.register") }}
      </button>
    </p>
  </section>
  <form
    v-else
    class="surface auth-card"
    aria-labelledby="register-title"
    novalidate
    @submit.prevent="submit"
  >
    <p v-if="formError" role="alert">{{ formError }}</p>
    <p>
      <label for="register-email">{{ t("account.email") }}</label>
      <input
        id="register-email"
        v-model="email"
        @input="delete fieldErrors.email"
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
      <PasswordInput
        id="register-password"
        ref="passwordField"
        v-model="password"
        @input="delete fieldErrors.password"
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
    <WriteAlert v-if="unsent">
      {{ alertText({ kind: "offline" }, "register") }}
    </WriteAlert>
  </form>
  <p class="auth-switch">
    <RouterLink
      :to="{
        name: 'login',
        query: route.query.returnTo ? { returnTo: route.query.returnTo } : {},
      }"
    >
      {{ t("pages.register.hasAccount") }}
    </RouterLink>
  </p>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import mascotUrl from "../../assets/moehrchen-tasche.webp";
import { afterLoginTarget } from "../../account/returnTo";
import { takeLoginFocus } from "../../account/signOut";
import { identityLoginUrl, useIdentity } from "../../account/useIdentity";
import { prepareIdentitySignIn, useSession } from "../../account/useSession";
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
const { options, failed, migrate } = useIdentity();
const legacyVisible = ref(route.query.migration === "1");
const notice = takeNotice();
const signedOutHere = ref(false);

const email = ref("");
const password = ref("");
const replacementEmail = ref("");
const replacementField = useTemplateRef<HTMLInputElement>("replacementField");
const replacementInvalid = ref(false);
const fieldErrors = ref<{ email?: "REQUIRED"; password?: "REQUIRED" }>({});
const formError = ref("");
const busy = ref(false);
const identityBusy = ref(false);
const identityLogoutFailed = ref(false);

async function enterIdentity(automatic = false): Promise<void> {
  if (identityBusy.value) return;
  identityBusy.value = true;
  identityLogoutFailed.value = false;
  try {
    // Do not let a deferred server logout delete the newly authenticated session on return.
    if (!(await prepareIdentitySignIn())) {
      identityLogoutFailed.value = true;
      return;
    }
    if (automatic) window.location.replace(identityLoginUrl);
    else window.location.assign(identityLoginUrl);
  } finally {
    identityBusy.value = false;
  }
}

const passwordField = useTemplateRef("passwordField");
const emailField = useTemplateRef<HTMLInputElement>("emailField");
// On a clean login, use Keycloak directly after the server confirms the feature.
// Keep the app page for logout feedback, errors, expired sessions and explicit migration.
watch(options, (current) => {
  if (
    current?.enabled &&
    !legacyVisible.value &&
    !signedOutHere.value &&
    !busy.value &&
    email.value === "" &&
    password.value === "" &&
    !notice &&
    !expired &&
    route.query.identityError !== "1" &&
    route.query.returnTo === undefined
  ) {
    void enterIdentity(true);
  }
});
// After signing out or returning from Keycloak for migration, focus the form (#173).
onMounted(() => {
  signedOutHere.value = takeLoginFocus();
  if (signedOutHere.value || legacyVisible.value) emailField.value?.focus();
});
const unsent = useFailedUntilReconnect();

async function toggleLegacy(): Promise<void> {
  legacyVisible.value = !legacyVisible.value;
  if (legacyVisible.value) {
    await nextTick();
    emailField.value?.focus();
  } else {
    password.value = "";
    replacementEmail.value = "";
    replacementInvalid.value = false;
    fieldErrors.value = {};
    formError.value = "";
  }
}

async function submit(): Promise<void> {
  if (busy.value) return;
  fieldErrors.value = {};
  formError.value = "";
  unsent.value = false;
  replacementInvalid.value = false;
  if (options.value?.enabled && legacyVisible.value && replacementField.value) {
    replacementInvalid.value = !replacementField.value.checkValidity();
  }
  // Empty fields are reported here; the server is only asked with both filled (#102).
  if (email.value === "") fieldErrors.value.email = "REQUIRED";
  if (password.value === "") fieldErrors.value.password = "REQUIRED";
  if (Object.keys(fieldErrors.value).length > 0 || replacementInvalid.value)
    return;
  const linking = options.value?.enabled && legacyVisible.value;
  const replacement = replacementEmail.value.trim() || undefined;
  busy.value = true;
  const outcome = await session.login(email.value, password.value);
  passwordField.value?.hide();
  if (outcome.ok) {
    password.value = "";
    if (linking) {
      // The user explicitly chose migration and just proved the old credentials.
      // The server binds the next OIDC login to this authenticated session.
      await migrate(replacement);
      if (failed.value) {
        await router.push({
          name: "account",
          query: { migrationFailed: replacement ? "replacement" : "1" },
        });
      }
    } else {
      await router.push(afterLoginTarget(route.query));
    }
  } else if (outcome.kind === "offline") {
    unsent.value = true;
  } else {
    // One generic message for every failure; it never names a field (US-24 AK 2).
    formError.value = errorText({
      kind: "error",
      error: { code: outcome.code, fields: [] },
    });
  }
  busy.value = false;
}
</script>

<template>
  <p
    v-if="
      route.query.deletion === 'COMPLETE' || route.query.deletion === 'PENDING'
    "
    role="status"
    class="auth-notice"
  >
    {{
      t(
        route.query.deletion === "COMPLETE"
          ? "identity.deletionComplete"
          : "identity.deletionRecovery",
      )
    }}
  </p>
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
  <p
    v-if="
      options?.enabled && !legacyVisible && route.query.identityError === '1'
    "
    role="alert"
    class="auth-notice"
  >
    {{ t("identity.loginFailed") }}
  </p>
  <div
    v-if="options?.enabled && !legacyVisible"
    class="surface auth-card jausi-login-identity-card"
  >
    <p>{{ t("identity.loginHint") }}</p>
    <p
      v-if="identityLogoutFailed && notice !== 'account.logoutFailed'"
      role="alert"
    >
      {{ t("account.logoutFailed") }}
    </p>
    <p>
      <button
        type="button"
        class="jausi-login-identity-primary"
        :disabled="identityBusy"
        @click="enterIdentity()"
      >
        {{ t("identity.login") }}
      </button>
    </p>
  </div>
  <form
    v-else
    id="legacy-login-form"
    class="surface auth-card"
    aria-labelledby="login-title"
    novalidate
    @submit.prevent="submit"
  >
    <p v-if="options?.enabled">{{ t("identity.migrationHint") }}</p>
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
    <div v-if="options?.enabled && legacyVisible" class="migration-replacement">
      <label for="migration-replacement-email">{{
        t("identity.replacementEmail")
      }}</label>
      <input
        id="migration-replacement-email"
        ref="replacementField"
        v-model.trim="replacementEmail"
        :readonly="busy"
        type="email"
        name="replacementEmail"
        autocomplete="off"
        maxlength="254"
        :aria-invalid="replacementInvalid ? 'true' : undefined"
        aria-describedby="migration-replacement-hint"
      />
      <p id="migration-replacement-hint">{{ t("identity.replacementHint") }}</p>
      <p v-if="replacementInvalid" role="alert">
        {{ t("identity.replacementInvalid") }}
      </p>
    </div>
    <button type="submit" :disabled="busy">
      {{ t(options?.enabled ? "identity.migrate" : "account.login") }}
    </button>
    <WriteAlert v-if="unsent">
      {{ alertText({ kind: "offline" }, "login") }}
    </WriteAlert>
  </form>
  <p v-if="options?.enabled" class="auth-switch">
    <button
      class="jausi-login-legacy-toggle"
      type="button"
      :aria-expanded="legacyVisible"
      :aria-controls="legacyVisible ? 'legacy-login-form' : undefined"
      :disabled="busy"
      @click="toggleLegacy"
    >
      {{ t(legacyVisible ? "identity.login" : "identity.legacyLogin") }}
    </button>
  </p>
  <p v-else class="auth-switch">
    <RouterLink
      :to="{
        name: 'register',
        query: route.query.returnTo ? { returnTo: route.query.returnTo } : {},
      }"
    >
      {{ t("pages.login.noAccount") }}
    </RouterLink>
  </p>
</template>

<style>
.surface.jausi-login-identity-card {
  margin: 0 auto;
  text-align: center;
}
.jausi-login-identity-primary {
  display: inline-flex;
  margin-inline: 0;
  max-width: 100%;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 8px 16px;
  border-radius: 999px;
  background: var(--violet);
  color: #fff;
  font-weight: 600;
  text-decoration: none;
}
.jausi-login-identity-primary:hover {
  background: var(--violet-dark);
}
.jausi-login-legacy-toggle {
  margin: 0;
  border: 0;
  background: transparent;
  text-decoration: underline;
}
</style>

<script setup lang="ts">
import { ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { afterLoginTarget } from "../../account/returnTo";
import { useSession } from "../../account/useSession";
import WriteAlert from "../../components/WriteAlert.vue";
import { alertText, errorText } from "../../i18n";
import { useFailedUntilReconnect } from "../../offline/offlineStatus";

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
// Set when a request answered 401 after the session had expired (see main.ts).
const expired = route.query.expired === "1";
const session = useSession();

const email = ref("");
const password = ref("");
const formError = ref("");
const busy = ref(false);
const unsent = useFailedUntilReconnect();

async function submit(): Promise<void> {
  busy.value = true;
  formError.value = "";
  unsent.value = false;
  const outcome = await session.login(email.value, password.value);
  busy.value = false;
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
      />
    </p>
    <p>
      <label for="login-password">{{ t("account.password") }}</label>
      <input
        id="login-password"
        v-model="password"
        type="password"
        name="password"
        autocomplete="current-password"
        required
      />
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
</template>

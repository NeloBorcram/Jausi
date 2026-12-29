<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useExperiencePathHints } from "../../account/experiencePaths";
import { useSession } from "../../account/useSession";
import { captureSessionScope } from "../../account/sessionScope";
import { request } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import {
  invitationCode,
  rememberPendingInvitation,
  takePendingInvitation,
} from "../../shopping/householdInvitation";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSession();
const hints = useExperiencePathHints();
const name = ref("");
const failure = ref(false);
const loading = ref(true);
const busy = ref(false);
const signedIn = computed(() => session.state.value === "signedIn");
let generation = 0;
async function load() {
  const run = ++generation;
  name.value = "";
  failure.value = false;
  busy.value = false;
  loading.value = true;
  const code = invitationCode(route.hash);
  try {
    if (!code) return;
    const result = await fetch("/api/household/invitation/preview", {
      headers: { Accept: "application/json", "X-Jausi-Invitation-Code": code },
      credentials:
        window.location.origin === "https://app-staging.jausi.at"
          ? "same-origin"
          : "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!result.ok) return;
    const data: unknown = await result.json();
    if (
      run === generation &&
      data &&
      typeof data === "object" &&
      "name" in data &&
      typeof data.name === "string"
    )
      name.value = data.name;
  } catch {
    // Invalid and unreachable invitations never grant access.
  } finally {
    if (run === generation) loading.value = false;
  }
}
onMounted(async () => {
  if (!invitationCode(route.hash)) {
    const pending = takePendingInvitation("household");
    if (pending) {
      await router.replace({ name: "join-household", hash: "#" + pending });
      return;
    }
  }
  await load();
});
watch(
  () => route.hash,
  () => void load(),
);
onUnmounted(() => generation++);
async function authenticate(target: "login" | "register") {
  const code = invitationCode(route.hash);
  if (!code || !rememberPendingInvitation(code, "household")) {
    failure.value = true;
    return;
  }
  await router.push({ name: target, query: { returnTo: "/join-household" } });
}
async function join() {
  const code = invitationCode(route.hash);
  if (
    !code ||
    !name.value ||
    !signedIn.value ||
    !hints.visible("household") ||
    busy.value ||
    writesBlocked.value
  )
    return;
  const run = generation;
  const scope = captureSessionScope();
  busy.value = true;
  failure.value = false;
  try {
    const result = await request("post", "/household/accept", {
      body: { code },
    });
    if (run !== generation || !scope()) return;
    if (result.ok) {
      takePendingInvitation("household");
      await router.replace({ name: "household" });
    } else failure.value = true;
  } catch {
    if (run === generation && scope()) failure.value = true;
  } finally {
    if (run === generation && scope()) busy.value = false;
  }
}
</script>

<template>
  <section class="surface join-household">
    <h1>{{ t("household.invitationTitle") }}</h1>
    <p v-if="loading" role="status">{{ t("status.loading") }}</p>
    <p v-else-if="!name" role="alert">
      {{ t("household.invitationUnavailable") }}
    </p>
    <template v-else>
      <p>{{ t("household.invitationMessage", { name }) }}</p>
      <p>{{ t("household.joinHint") }}</p>
      <template v-if="signedIn">
        <button
          type="button"
          :disabled="busy || writesBlocked || !hints.visible('household')"
          @click="join"
        >
          {{ t("household.join") }}
        </button>
        <p v-if="!hints.visible('household')">
          {{ t("household.unavailable") }}
        </p>
      </template>
      <template v-else-if="session.state.value === 'signedOut'">
        <p>{{ t("household.signIn") }}</p>
        <button type="button" @click="authenticate('login')">
          {{ t("shopping.members.signIn") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          @click="authenticate('register')"
        >
          {{ t("shopping.members.createAccount") }}
        </button>
      </template>
    </template>
    <p v-if="failure" role="alert">{{ t("household.joinError") }}</p>
  </section>
</template>
<style scoped>
.join-household {
  display: grid;
  gap: var(--space-3);
  width: min(100%, 30rem);
  margin: var(--space-3) auto;
  padding: var(--space-4);
}
.join-household h1,
.join-household p {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>

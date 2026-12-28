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
  previewInvitation,
  rememberPendingInvitation,
  takePendingInvitation,
  type InvitationPreview,
} from "../../shopping/householdInvitation";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSession();
const hints = useExperiencePathHints();
const preview = ref<InvitationPreview | null>(null);
const loading = ref(true);
const busy = ref(false);
const failure = ref(false);
const signedIn = computed(() => session.state.value === "signedIn");
let generation = 0;
async function load(): Promise<void> {
  const run = ++generation;
  preview.value = null;
  loading.value = true;
  failure.value = false;
  busy.value = false;
  const code = invitationCode(route.hash);
  const data = code ? await previewInvitation(code) : null;
  if (run !== generation) return;
  preview.value = data;
  loading.value = false;
}
onMounted(async () => {
  if (!invitationCode(route.hash)) {
    const pending = takePendingInvitation();
    if (pending) {
      await router.replace({ name: "join-shopping", hash: "#" + pending });
      return;
    }
  }
  await load();
});
watch(
  () => route.hash,
  () => void load(),
);
onUnmounted(() => {
  generation++;
});

async function authenticate(name: "login" | "register"): Promise<void> {
  const code = invitationCode(route.hash);
  if (!code || !rememberPendingInvitation(code)) {
    failure.value = true;
    return;
  }
  await router.push({ name, query: { returnTo: "/join-shopping" } });
}

async function join(): Promise<void> {
  const code = invitationCode(route.hash);
  if (
    !code ||
    !preview.value ||
    !signedIn.value ||
    !hints.visible("household") ||
    busy.value ||
    writesBlocked.value
  )
    return;
  const scope = captureSessionScope();
  const run = generation;
  busy.value = true;
  failure.value = false;
  try {
    const result = await request("post", "/shopping-invitations/accept", {
      body: { code, viaLink: true },
    });
    if (generation !== run || !scope()) return;
    if (result.ok) {
      takePendingInvitation();
      await router.replace({
        name: "shopping",
        query: { list: String(result.data.listId) },
      });
    } else {
      failure.value = true;
      if (result.kind === "error" && result.status === 404)
        preview.value = null;
    }
  } catch {
    if (generation === run && scope()) failure.value = true;
  } finally {
    if (generation === run) busy.value = false;
  }
}
</script>

<template>
  <section class="surface invitation">
    <h1>{{ t("shopping.members.invitationTitle") }}</h1>
    <p v-if="loading" role="status">{{ t("status.loading") }}</p>
    <template v-else-if="preview">
      <h2>
        {{
          t(
            preview.inviterName
              ? "shopping.members.namedInvitation"
              : "shopping.members.anonymousInvitation",
            { name: preview.inviterName, list: preview.listName },
          )
        }}
      </h2>
      <p>{{ t("shopping.members.previewHint") }}</p>
      <p v-if="failure" role="alert">{{ t("shopping.members.joinError") }}</p>
      <button
        v-if="signedIn"
        type="button"
        :disabled="busy || writesBlocked || !hints.visible('household')"
        @click="join"
      >
        {{ t("shopping.members.addSharedList") }}
      </button>
      <template v-else-if="session.state.value === 'signedOut'">
        <p>{{ t("shopping.members.authRequired") }}</p>
        <div class="invitation-actions">
          <button type="button" @click="authenticate('login')">
            {{ t("shopping.members.signIn") }}
          </button>
          <button
            class="btn-secondary"
            type="button"
            @click="authenticate('register')"
          >
            {{ t("shopping.members.createAccount") }}
          </button>
        </div>
      </template>
    </template>
    <p v-else role="alert">{{ t("shopping.members.invitationUnavailable") }}</p>
    <RouterLink v-if="signedIn" :to="{ name: 'shopping' }">{{
      t("shopping.members.backToLists")
    }}</RouterLink>
  </section>
</template>

<style scoped>
.invitation {
  width: min(100%, 36rem);
  margin: var(--space-3) auto;
  padding: var(--space-4);
  display: grid;
  gap: var(--space-3);
  border-radius: 12px;
  box-sizing: border-box;
}
.invitation h1,
.invitation h2,
.invitation p {
  margin: 0;
  overflow-wrap: anywhere;
}
.invitation h2 {
  font-size: 1.25rem;
}
.invitation-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.invitation button {
  min-height: 44px;
  margin: 0;
}
</style>

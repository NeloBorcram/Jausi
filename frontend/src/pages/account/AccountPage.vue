<script setup lang="ts">
import OfflineHint from "../../offline/OfflineHint.vue";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { RouterLink, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useAccountDeletion } from "../../account/useAccountDeletion";
import WriteAlert from "../../components/WriteAlert.vue";
import AccountAvatar from "../../components/AccountAvatar.vue";
import { signOutAndLeave } from "../../account/signOut";
import { useSession, type AccountOutcome } from "../../account/useSession";
import { alertText, errorText } from "../../i18n";
import { setNotice, takeNotice } from "../../notice";
import { takeAvatarReturn } from "../../account/avatarReturn";
import { writesBlocked } from "../../offline/offlineStatus";

const { t } = useI18n();
const router = useRouter();
const session = useSession();
const deletion = useAccountDeletion();
const initial = computed(() =>
  (session.email.value || "?").charAt(0).toLocaleUpperCase(),
);

const password = ref("");
const passwordError = ref("");
const formError = ref("");
/** Message of a failed deletion other than a password error, shown at its button. */
const deleteFailed = ref("");
const busy = ref(false);
/** The danger zone is folded in until asked for. */
const dangerOpen = ref(false);

/**
 * Shows a failed outcome next to the password field or as a general message.
 * A missing connection is left to the offline badge and, for the deletion, to deleteFailed.
 */
function show(outcome: AccountOutcome): void {
  passwordError.value = "";
  formError.value = "";
  if (outcome.ok || outcome.kind === "offline") return;
  if (outcome.fields.password) {
    passwordError.value = t(`errors.reason.${outcome.fields.password}`);
  } else {
    formError.value = errorText({
      kind: "error",
      error: { code: outcome.code, fields: [] },
    });
  }
}

async function logout(): Promise<void> {
  busy.value = true;
  await signOutAndLeave(router);
  busy.value = false;
}

// One-off confirmation from the avatar page, gone after 4 s; the focus returns to the button
// that opened the avatar page (#174).
const notice = ref(takeNotice());
// Once the message is gone its box stays (hidden) so nothing below it moves, at any text size.
const noticeGone = ref(false);
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
const avatarButton = ref<HTMLButtonElement | null>(null);
onMounted(async () => {
  if (notice.value)
    noticeTimer = setTimeout(() => (noticeGone.value = true), 4000);
  if (takeAvatarReturn()) {
    await nextTick();
    avatarButton.value?.focus();
  }
});
onBeforeUnmount(() => clearTimeout(noticeTimer));

function changeAvatar(): void {
  void router.push({ name: "account-avatar" });
}

function startDeletion(): void {
  password.value = "";
  show({ ok: true });
  deleteFailed.value = "";
  deletion.start();
}

function submitPassword(): void {
  const outcome = deletion.submitPassword(password.value);
  show(outcome);
}

// Closing without deleting returns the focus to the button that opened the steps (#100).
const deleteButton = ref<HTMLButtonElement | null>(null);

async function cancelDeletion(): Promise<void> {
  // A sent deletion cannot be taken back.
  if (busy.value) return;
  password.value = "";
  show({ ok: true });
  deleteFailed.value = "";
  deletion.cancel();
  await nextTick();
  deleteButton.value?.focus();
}

// The password step takes the focus, also after a wrong password.
const passwordInput = ref<HTMLInputElement | null>(null);
watch(passwordInput, (input) => input?.focus());

// The last question takes the focus, on the harmless answer (#100).
const cancelButton = ref<HTMLButtonElement | null>(null);
watch(cancelButton, (button) => button?.focus());

async function confirmDeletion(): Promise<void> {
  busy.value = true;
  deleteFailed.value = "";
  const outcome = await deletion.confirm();
  busy.value = false;
  password.value = "";
  if (!outcome.ok && (outcome.kind === "offline" || !outcome.fields.password)) {
    show({ ok: true });
    deleteFailed.value =
      outcome.kind === "offline"
        ? (alertText(outcome, "delete") ?? "")
        : outcome.code === "TOO_MANY_ATTEMPTS"
          ? errorText({
              kind: "error",
              error: { code: outcome.code, fields: [] },
            })
          : t("account.deleteFailed");
    return;
  }
  show(outcome);
  if (!outcome.ok) return;
  setNotice("account.deleted");
  await router.push({ name: "login" });
}
</script>

<template>
  <div class="account-page">
    <h1>{{ t("pages.account.title") }}</h1>
    <p v-if="notice" role="status" class="notice" :class="{ gone: noticeGone }">
      {{ t(notice) }}
    </p>
    <section class="account-head">
      <AccountAvatar
        :initial="initial"
        :avatar="session.avatar.value"
        style="--avatar-size: 88px"
      />
      <p class="account-email">{{ session.email.value }}</p>
    </section>
    <OfflineHint v-if="writesBlocked" id="write-blocked" role="status">
      {{ t("account.offlineNote") }}
    </OfflineHint>
    <p v-if="formError" role="alert">{{ formError }}</p>

    <section aria-labelledby="settings-heading" class="surface settings">
      <h2 id="settings-heading">{{ t("account.settings") }}</h2>
      <button
        ref="avatarButton"
        type="button"
        class="row"
        :disabled="writesBlocked"
        :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
        @click="changeAvatar"
      >
        {{ t("account.changeAvatar") }}
      </button>
      <button type="button" class="row" :disabled="busy" @click="logout">
        {{ t("account.logout") }}
      </button>
    </section>

    <nav class="surface legal-links" :aria-label="t('nav.legal')">
      <RouterLink class="row" :to="{ name: 'privacy' }">{{
        t("nav.privacy")
      }}</RouterLink>
      <RouterLink class="row" :to="{ name: 'imprint' }">{{
        t("nav.imprint")
      }}</RouterLink>
    </nav>

    <section class="danger">
      <button
        type="button"
        class="destructive row"
        aria-controls="danger-panel"
        :aria-expanded="dangerOpen ? 'true' : 'false'"
        :disabled="writesBlocked"
        :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
        @click="dangerOpen = !dangerOpen"
      >
        {{ t("account.deleteTrigger") }}
      </button>
      <div v-if="dangerOpen" id="danger-panel" class="surface">
        <template v-if="deletion.step.value === 'idle'">
          <p>{{ t("account.deleteIntro") }}</p>
          <button
            ref="deleteButton"
            type="button"
            class="destructive filled"
            :disabled="writesBlocked"
            :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
            @click="startDeletion"
          >
            {{ t("account.deleteFinal") }}
          </button>
        </template>

        <form
          v-else-if="deletion.step.value === 'password'"
          novalidate
          @submit.prevent="submitPassword"
          @keydown.esc="cancelDeletion"
        >
          <p>
            <label for="delete-password">
              {{ t("account.deletePasswordLabel") }}
            </label>
            <input
              id="delete-password"
              ref="passwordInput"
              v-model="password"
              @input="passwordError = ''"
              type="password"
              name="password"
              autocomplete="current-password"
              required
              :aria-invalid="passwordError ? 'true' : undefined"
              :aria-describedby="
                passwordError ? 'delete-password-error' : undefined
              "
            />
            <span v-if="passwordError" id="delete-password-error" role="alert">
              {{ passwordError }}
            </span>
          </p>
          <button
            type="submit"
            :disabled="writesBlocked"
            :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
          >
            {{ t("account.deleteContinue") }}
          </button>
          <button type="button" @click="cancelDeletion">
            {{ t("account.cancel") }}
          </button>
        </form>

        <div
          v-else
          role="dialog"
          aria-labelledby="confirm-title"
          @keydown.esc="cancelDeletion"
        >
          <h3 id="confirm-title">{{ t("account.deleteConfirmTitle") }}</h3>
          <p>{{ t("account.deleteConfirmText") }}</p>
          <WriteAlert v-if="deleteFailed">{{ deleteFailed }}</WriteAlert>
          <button
            type="button"
            :disabled="busy || writesBlocked"
            :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
            @click="confirmDeletion"
          >
            {{ t("account.deleteConfirm") }}
          </button>
          <button
            ref="cancelButton"
            type="button"
            :disabled="busy"
            @click="cancelDeletion"
          >
            {{ t("account.cancel") }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.account-page {
  max-width: 560px;
  margin: 0 auto;
}
/* Style B: a violet head with the avatar and the address below it. */
.account-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-3);
  border-radius: var(--radius-card);
  background: var(--violet);
  color: #fff;
}
.account-head :deep(.account-avatar:not(.figure)) {
  border: 3px solid #fff;
}
.account-head :deep(.account-avatar.figure) {
  --ring-width: 3px;
  --ring-color: #fff;
}
.account-head :deep(.account-avatar:not(.figure)) {
  background: var(--violet-dark);
}
/* A long address wraps instead of widening the page. */
.account-email {
  margin: 0;
  max-width: 100%;
  text-align: center;
  overflow-wrap: anywhere;
}
.settings h2 {
  margin: 0 0 var(--space-2);
  font-size: 1rem;
}
.row {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 48px;
  margin: 0;
  border: 0;
  border-radius: var(--radius);
  background: none;
  text-align: left;
}
/* Links look like the buttons next to them: same edge, size and weight. */
a.row {
  box-sizing: border-box;
  padding: 0 var(--space-3);
  color: var(--violet-dark);
  font-size: 1rem;
  font-weight: 600;
  text-decoration: none;
}
.settings .row + .row,
.legal-links .row + .row {
  border-top: 1px solid var(--border);
}
.danger {
  margin: var(--space-4) 0;
}
/* Same error red as "Löschen" on the recipe page; AA contrast on the card. */
.destructive {
  border-color: var(--danger);
  color: var(--danger);
}
.danger .row {
  padding: 0 var(--space-3);
  background: var(--surface);
  border: 1px solid var(--danger);
  border-radius: var(--radius-card);
}
.danger .surface {
  margin: var(--space-2) 0 0;
}
.destructive.filled {
  background: var(--danger);
  color: #fff;
}
</style>

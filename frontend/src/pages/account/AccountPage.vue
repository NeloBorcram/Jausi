<script setup lang="ts">
import OfflineHint from "../../offline/OfflineHint.vue";
import { nextTick, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useAccountDeletion } from "../../account/useAccountDeletion";
import WriteAlert from "../../components/WriteAlert.vue";
import {
  describeLogout,
  useSession,
  type AccountOutcome,
} from "../../account/useSession";
import { alertText, errorText } from "../../i18n";
import { setNotice } from "../../notice";
import { writesBlocked } from "../../offline/offlineStatus";

const { t } = useI18n();
const router = useRouter();
const session = useSession();
const deletion = useAccountDeletion();

const password = ref("");
const passwordError = ref("");
const formError = ref("");
/** Message of a failed deletion other than a password error, shown at its button. */
const deleteFailed = ref("");
const busy = ref(false);
const localOnlyHint = ref(false);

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
  const outcome = await session.logout();
  busy.value = false;
  const followUp = describeLogout(outcome);
  show(followUp.leave ? { ok: true } : outcome);
  localOnlyHint.value = followUp.localOnlyHint;
  if (followUp.leave) await router.push({ name: "login" });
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
        : errorText({
            kind: "error",
            error: { code: outcome.code, fields: [] },
          });
    return;
  }
  show(outcome);
  if (!outcome.ok) return;
  setNotice("account.deleted");
  await router.push({ name: "login" });
}
</script>

<template>
  <h1>{{ t("pages.account.title") }}</h1>
  <p v-if="session.email.value" class="account-email">
    {{ t("pages.account.signedInAs", { email: session.email.value }) }}
  </p>
  <p v-if="formError" role="alert">{{ formError }}</p>
  <p v-if="localOnlyHint" role="status">{{ t("account.logoutLocalOnly") }}</p>

  <p>
    <button type="button" :disabled="busy" @click="logout">
      {{ t("account.logout") }}
    </button>
  </p>

  <section aria-labelledby="legal-heading" class="legal">
    <h2 id="legal-heading">{{ t("nav.legal") }}</h2>
    <ul class="surface">
      <li v-for="page in ['privacy', 'imprint']" :key="page">
        <RouterLink :to="{ name: page }">
          {{ t(`nav.${page}`) }}
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </RouterLink>
      </li>
    </ul>
  </section>

  <section aria-labelledby="delete-heading" class="surface">
    <h2 id="delete-heading">{{ t("account.deleteAccount") }}</h2>
    <p>{{ t("account.deleteIntro") }}</p>

    <button
      v-if="deletion.step.value === 'idle'"
      ref="deleteButton"
      type="button"
      class="destructive"
      :disabled="writesBlocked"
      :aria-describedby="writesBlocked ? 'write-blocked' : undefined"
      @click="startDeletion"
    >
      {{ t("account.deleteAccount") }}
    </button>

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
      role="alertdialog"
      aria-labelledby="confirm-title"
      @keydown.esc="cancelDeletion"
    >
      <h3 id="confirm-title">{{ t("account.deleteConfirmTitle") }}</h3>
      <p>{{ t("account.deleteConfirmText") }}</p>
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
    <WriteAlert v-if="deleteFailed">{{ deleteFailed }}</WriteAlert>
    <OfflineHint v-if="writesBlocked" id="write-blocked">
      {{ t("offline.writeBlocked") }}
    </OfflineHint>
  </section>
</template>

<style scoped>
/* A long address wraps instead of widening the page. */
.account-email {
  overflow-wrap: anywhere;
}
/* Same error red as "Löschen" on the recipe page; AA contrast on the card. */
.destructive {
  border-color: var(--danger);
  color: var(--danger);
}
.legal {
  margin: var(--space-4) 0;
}
.legal h2 {
  margin: 0 0 var(--space-2);
  font-size: 1rem;
}
.legal ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.legal li + li {
  border-top: 1px solid var(--border);
}
.legal a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: 48px;
  padding: var(--space-2) var(--space-3);
  color: var(--text);
  text-decoration: none;
}
.legal svg {
  flex: none;
  width: 1.1rem;
  height: 1.1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
}
</style>

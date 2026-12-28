<script setup lang="ts">
import BuildVersion from "../../components/BuildVersion.vue";
import LinkedAccountDeletionPanel from "./LinkedAccountDeletionPanel.vue";
import PersonalSecurityPanel from "./PersonalSecurityPanel.vue";
import { useExperiencePathHints } from "../../account/experiencePaths";
import AccountPreferencesPanel from "./AccountPreferencesPanel.vue";
import StarterCopyPreferencePanel from "./StarterCopyPreferencePanel.vue";
import ThemePreferences from "../../theme/ThemePreferences.vue";
import AccountFeaturePreferencesPanel from "./AccountFeaturePreferencesPanel.vue";
import OfflineHint from "../../offline/OfflineHint.vue";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useAccountDeletion } from "../../account/useAccountDeletion";
import WriteAlert from "../../components/WriteAlert.vue";
import AccountAvatar from "../../components/AccountAvatar.vue";
import EmailText from "../../components/EmailText.vue";
import AppIcon from "../../components/AppIcon.vue";
import { signOutAndLeave } from "../../account/signOut";
import { useIdentity } from "../../account/useIdentity";
import { useSession, type AccountOutcome } from "../../account/useSession";
import { alertText, errorText } from "../../i18n";
import { setNotice, takeNotice } from "../../notice";
import { takeAvatarReturn } from "../../account/avatarReturn";
import { writesBlocked } from "../../offline/offlineStatus";

const householdHints = useExperiencePathHints();
const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const session = useSession();
const { options, failed, migrate } = useIdentity();
const migrationBusy = ref(false);
// A replacement needs a fresh password proof. Never retry it as a bodyless request.
const retryReplacement = computed(
  () => route.query.migrationFailed === "replacement",
);
const migrationFailed = computed(
  () => failed.value || route.query.migrationFailed === "1",
);

async function retryMigration(): Promise<void> {
  if (migrationBusy.value || writesBlocked.value) return;
  migrationBusy.value = true;
  try {
    await migrate();
  } finally {
    migrationBusy.value = false;
  }
}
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

/** The row's subtitle; while the row is disabled offline, the offline note says why instead. */
function describedBy(subtitle: string): string {
  return writesBlocked.value ? "write-blocked" : subtitle;
}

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
    <p v-if="notice" role="status" class="notice" :class="{ gone: noticeGone }">
      {{ t(notice) }}
    </p>
    <section class="account-head">
      <h1 class="visually-hidden">{{ t("pages.account.title") }}</h1>
      <div class="account-medallion">
        <AccountAvatar
          :initial="initial"
          :avatar="session.avatar.value"
          style="--avatar-size: 104px"
        />
        <RouterLink
          class="avatar-badge"
          :to="{ name: 'account-avatar' }"
          aria-hidden="true"
          tabindex="-1"
        >
          <AppIcon name="pencil" :size="18" />
        </RouterLink>
      </div>
      <p class="account-email">
        <EmailText :value="session.email.value ?? ''" />
      </p>
      <span class="account-chip">
        <i aria-hidden="true"></i>
        {{ t("account.signedIn") }}
      </span>
    </section>
    <OfflineHint v-if="writesBlocked" id="write-blocked" role="status">
      {{ t("account.offlineNote") }}
    </OfflineHint>
    <p v-if="formError" role="alert">{{ formError }}</p>
    <p
      v-if="retryReplacement && options?.canMigrate"
      role="alert"
      class="notice"
    >
      {{ t("identity.replacementStartFailed") }}
    </p>
    <p
      v-else-if="migrationFailed && !options?.linked"
      role="alert"
      class="notice"
    >
      {{ t("identity.migrationStartFailed") }}
    </p>

    <ThemePreferences />

    <section aria-labelledby="settings-heading" class="group">
      <h2 id="settings-heading">{{ t("account.settings") }}</h2>
      <div class="card">
        <button
          ref="avatarButton"
          type="button"
          class="row"
          :aria-describedby="describedBy('avatar-sub')"
          :disabled="writesBlocked"
          @click="changeAvatar"
        >
          <span class="tile tile-violet">
            <AppIcon name="smile" :size="22" />
          </span>
          <span class="row-text">
            <span id="avatar-title" class="row-title">{{
              t("account.changeAvatar")
            }}</span>
            <span id="avatar-sub" class="row-sub" aria-hidden="true">{{
              t("account.avatarHint")
            }}</span>
          </span>
          <AppIcon class="chev" name="chevron-right" :size="20" />
        </button>
        <button
          type="button"
          class="row"
          aria-describedby="logout-sub"
          :disabled="busy"
          @click="logout"
        >
          <span class="tile tile-orange">
            <AppIcon name="log-out" :size="22" />
          </span>
          <span class="row-text">
            <span id="logout-title" class="row-title">{{
              t("account.logout")
            }}</span>
            <span id="logout-sub" class="row-sub" aria-hidden="true">{{
              t("account.logoutHint")
            }}</span>
          </span>
          <AppIcon class="chev" name="chevron-right" :size="20" />
        </button>
      </div>
    </section>

    <section
      v-if="householdHints.visible('household')"
      class="surface"
      style="padding: var(--space-3)"
    >
      <RouterLink class="btn-secondary" :to="{ name: 'household' }">{{
        t("household.title")
      }}</RouterLink>
    </section>
    <AccountPreferencesPanel />
    <StarterCopyPreferencePanel />

    <section
      v-if="options?.canMigrate"
      class="group"
      aria-labelledby="identity-heading"
    >
      <h2 id="identity-heading">{{ t("identity.title") }}</h2>
      <div class="card">
        <p>{{ t("identity.migrationHint") }}</p>
        <RouterLink
          v-if="retryReplacement"
          :to="{ name: 'login', query: { migration: '1' } }"
        >
          {{ t("identity.retryReplacement") }}
        </RouterLink>
        <button
          v-else
          type="button"
          :disabled="writesBlocked || migrationBusy"
          @click="retryMigration"
        >
          {{
            t(migrationBusy ? "identity.migrationStarting" : "identity.migrate")
          }}
        </button>
      </div>
    </section>

    <section
      v-else-if="options?.linked"
      class="group"
      aria-labelledby="identity-linked-heading"
    >
      <h2 id="identity-linked-heading">{{ t("identity.signInAccount") }}</h2>
      <div class="card">
        <div class="identity-summary">
          <span class="tile tile-violet">
            <AppIcon name="user" :size="22" />
          </span>
          <span class="row-text">
            <strong class="row-title">{{
              t("identity.managedByJausi")
            }}</strong>
            <span v-if="session.email.value" class="row-sub">
              <EmailText :value="session.email.value" />
            </span>
          </span>
        </div>
      </div>
    </section>

    <AccountFeaturePreferencesPanel />

    <section aria-labelledby="personal-security-heading" class="group">
      <h2 id="personal-security-heading">{{ t("personalSecurity.title") }}</h2>
      <div class="card">
        <PersonalSecurityPanel />
      </div>
    </section>

    <section aria-labelledby="legal-heading" class="group">
      <h2 id="legal-heading">{{ t("nav.legal") }}</h2>
      <nav class="card" aria-labelledby="legal-heading">
        <RouterLink
          class="row"
          :to="{ name: 'privacy' }"
          aria-describedby="privacy-sub"
        >
          <span class="tile tile-green">
            <AppIcon name="shield" :size="22" />
          </span>
          <span class="row-text">
            <span id="privacy-title" class="row-title">{{
              t("nav.privacy")
            }}</span>
            <span id="privacy-sub" class="row-sub" aria-hidden="true">{{
              t("account.privacyHint")
            }}</span>
          </span>
          <AppIcon class="chev" name="chevron-right" :size="20" />
        </RouterLink>
        <RouterLink
          class="row"
          :to="{ name: 'imprint' }"
          aria-describedby="imprint-sub"
        >
          <span class="tile tile-violet">
            <AppIcon name="file-text" :size="22" />
          </span>
          <span class="row-text">
            <span id="imprint-title" class="row-title">{{
              t("nav.imprint")
            }}</span>
            <span id="imprint-sub" class="row-sub" aria-hidden="true">{{
              t("account.imprintHint")
            }}</span>
          </span>
          <AppIcon class="chev" name="chevron-right" :size="20" />
        </RouterLink>
      </nav>
    </section>

    <LinkedAccountDeletionPanel v-if="options?.linked" />
    <section v-else class="danger">
      <button
        type="button"
        class="row"
        aria-controls="danger-panel"
        :aria-describedby="describedBy('delete-sub')"
        :aria-expanded="dangerOpen ? 'true' : 'false'"
        :disabled="writesBlocked"
        @click="dangerOpen = !dangerOpen"
      >
        <span class="tile tile-red">
          <AppIcon name="trash" :size="22" />
        </span>
        <span class="row-text">
          <span id="delete-title" class="row-title">{{
            t("account.deleteTrigger")
          }}</span>
          <span id="delete-sub" class="row-sub" aria-hidden="true">{{
            t("account.deleteHint")
          }}</span>
        </span>
        <AppIcon class="chev" name="chevron-right" :size="20" />
      </button>
      <div v-if="dangerOpen" id="danger-panel" class="danger-panel">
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

    <BuildVersion />
  </div>
</template>

<style scoped>
.account-page {
  max-width: 560px;
  margin: 0 auto;
  padding-top: var(--space-3);
}
/* Head card: gradient with a fine dot pattern (mockup 175-konto). */
.account-head {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 26px var(--space-3) 20px;
  border-radius: 20px;
  background-color: #6b4c9a;
  background-image: linear-gradient(135deg, #4a3470, #6b4c9a 60%, #7d5aae);
  box-shadow: 0 8px 24px rgb(74 52 112 / 25%);
  color: #fff;
  text-align: center;
  overflow: hidden;
}
.account-head::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image: radial-gradient(
    rgb(255 255 255 / 16%) 1.4px,
    transparent 1.5px
  );
  background-size: 22px 22px;
  pointer-events: none;
}
.account-medallion {
  position: relative;
  z-index: 1;
  width: 104px;
  height: 104px;
  margin-bottom: 10px;
}
.account-head :deep(.account-avatar) {
  box-shadow: 0 4px 14px rgb(0 0 0 / 25%);
}
.account-head :deep(.account-avatar:not(.figure)) {
  border: 4px solid #fff;
  background: var(--violet-dark);
}
.account-head :deep(.account-avatar.figure) {
  --ring-width: 4px;
  --ring-color: #fff;
}
/* Visible 36 px, hit area 44 px through the pseudo element (the inset is measured from the
   padding box, inside the 3 px border); not in the tab order, the
   "Avatar ändern" row is the keyboard route. */
.avatar-badge {
  position: absolute;
  right: -2px;
  bottom: 2px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 3px solid #6b4c9a;
  border-radius: 50%;
  background: #ffd95a;
  color: #4a3270;
}
.avatar-badge::before {
  content: "";
  position: absolute;
  inset: -7px;
}
/* A long address wraps instead of widening the page. */
.account-email {
  position: relative;
  z-index: 1;
  margin: 0;
  max-width: 100%;
  font-size: 17px;
  font-weight: 700;
  /* Emergency brake for parts without a break opportunity; breaks normally come from <wbr>. */
  overflow-wrap: anywhere;
}
.account-chip {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 3px 12px 3px 8px;
  border: 1px solid rgb(255 255 255 / 40%);
  border-radius: 999px;
  background: rgb(255 255 255 / 18%);
  font-size: 14px;
  font-weight: 700;
}
.account-chip i {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #88c13f;
}
.group {
  margin: 22px 0 0;
}
.group h2 {
  margin: 0 4px 8px;
  color: var(--violet-dark);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.card {
  overflow: hidden;
  border: 1px solid #e3d9ee;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 2px 10px rgb(107 76 154 / 14%);
}
.identity-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 14px 10px 12px;
}
.identity-summary .row-sub {
  overflow-wrap: anywhere;
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  margin: 0;
  padding: 10px 14px 10px 12px;
  border: 0;
  border-radius: 0;
  background: none;
  color: var(--text);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.card .row,
.danger .row {
  border-radius: 0;
}
.row:hover:not(:disabled) {
  background: #f6effb;
}
.row:focus-visible {
  outline-offset: -3px;
}
.row + .row {
  border-top: 1px solid #efe7f6;
}
.tile {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
}
.tile-violet {
  background: #f1e9f7;
  color: #6b4c9a;
}
.tile-green {
  background: #eaf3dc;
  color: #3f6b12;
}
.tile-orange {
  background: #fff0e4;
  color: #8a3f0c;
}
.tile-red {
  background: #fdecea;
  color: #b42318;
}
.row-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.row-title,
.row-sub {
  display: block;
}
.row-title {
  color: #4a3270;
  font-size: 1rem;
  font-weight: 700;
}
.row-sub {
  color: #5d5462;
  font-size: 0.875rem;
  line-height: 1.45;
}
.chev {
  flex: none;
  color: #8f7fa6;
}
/* Danger zone: dashed frame, 22 px below the legal card; the steps open inside it. */
.danger {
  margin: 22px 0 var(--space-4);
  border: 1.5px dashed #e4b5b0;
  border-radius: 16px;
  background: #fff;
  overflow: hidden;
}
.danger .row-title {
  color: #b42318;
}
.danger-panel {
  padding: var(--space-3);
  border-top: 1px dashed #e4b5b0;
}
.danger-panel > :first-child {
  margin-top: 0;
}
.danger-panel > :last-child {
  margin-bottom: 0;
}
.destructive {
  border-color: var(--danger);
  color: var(--danger);
}
.destructive.filled {
  background: var(--danger);
  color: #fff;
}
</style>

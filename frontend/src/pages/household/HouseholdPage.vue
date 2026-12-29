<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useExperiencePathHints } from "../../account/experiencePaths";
import { sessionRevision } from "../../account/useSession";
import { useHousehold } from "../../household/useHousehold";

const { t, locale } = useI18n();
const hints = useExperiencePathHints();
const home = useHousehold(() => hints.visible("household"));
const { household, loaded, available, busy, failure, inviteCode } = home;
const name = ref("");
const code = ref("");
const copied = ref(false);
const inviteField = ref<HTMLInputElement | null>(null);
const confirm = ref<number | "leave" | "disband" | null>(null);
const owner = computed(() => household.value?.role === "OWNER");
const canInvite = computed(
  () => !!household.value && household.value.members.length < 12,
);
const validCode = computed(() => /^[A-Za-z0-9_-]{43}$/.test(code.value.trim()));
const link = computed(() =>
  inviteCode.value
    ? new URL("/join-household#" + inviteCode.value, window.location.origin)
        .href
    : "",
);
watch(
  () => household.value?.name,
  (value) => {
    name.value = value ?? "";
  },
  { immediate: true },
);
watch(
  () => household.value?.id,
  () => {
    confirm.value = null;
  },
);
watch([sessionRevision, available], () => {
  code.value = "";
  confirm.value = null;
  copied.value = false;
});
watch(inviteCode, () => {
  copied.value = false;
});
async function save() {
  if (!name.value.trim()) return;
  if (household.value) await home.rename(name.value.trim());
  else await home.create(name.value.trim());
}
async function join() {
  if (validCode.value && (await home.accept(code.value.trim())))
    code.value = "";
}
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    copied.value = true;
  } catch {
    inviteField.value?.select();
  }
}
async function confirmAction() {
  const action = confirm.value;
  if (action === "disband") await home.disband();
  else if (action === "leave") await home.leave();
  else if (typeof action === "number") await home.remove(action);
  confirm.value = null;
}
function date(value: string) {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
</script>

<template>
  <div class="household-page">
    <header>
      <h1>{{ t("household.title") }}</h1>
      <p>{{ t("household.intro") }}</p>
    </header>
    <p v-if="!available" role="status">{{ t("household.unavailable") }}</p>
    <template v-else>
      <p v-if="failure" role="alert">
        {{ t("household.error") }}
        <button
          type="button"
          class="btn-secondary"
          :disabled="busy"
          @click="home.refresh"
        >
          {{ t("shopping.reload") }}
        </button>
      </p>
      <p v-if="!loaded && busy" role="status">{{ t("status.loading") }}</p>
      <template v-if="loaded && !household">
        <form class="surface home-section" @submit.prevent="save">
          <h2>{{ t("household.create") }}</h2>
          <label for="household-name">{{ t("household.name") }}</label>
          <input
            id="household-name"
            v-model="name"
            maxlength="100"
            required
            :disabled="busy"
          />
          <button type="submit" :disabled="busy || !name.trim()">
            {{ t("household.create") }}
          </button>
        </form>
        <form class="surface home-section" @submit.prevent="join">
          <h2>{{ t("household.join") }}</h2>
          <p>{{ t("household.joinHint") }}</p>
          <label for="household-code">{{ t("shopping.members.code") }}</label>
          <input
            id="household-code"
            v-model="code"
            maxlength="43"
            autocomplete="off"
            spellcheck="false"
            :disabled="busy"
          />
          <button type="submit" :disabled="busy || !validCode">
            {{ t("household.join") }}
          </button>
        </form>
      </template>
      <template v-if="household">
        <section class="surface home-section">
          <template v-if="owner">
            <form class="home-form" @submit.prevent="save">
              <label for="household-rename">{{ t("household.name") }}</label>
              <input
                id="household-rename"
                v-model="name"
                maxlength="100"
                required
                :disabled="busy"
              />
              <button
                type="submit"
                class="btn-secondary"
                :disabled="
                  busy || !name.trim() || name.trim() === household.name
                "
              >
                {{ t("shopping.save") }}
              </button>
            </form>
          </template>
          <h2 v-else>{{ household.name }}</h2>
          <RouterLink
            v-if="household.sharedPantryAvailable"
            class="btn-secondary"
            :to="{ name: 'pantry' }"
            >{{ t("household.sharedPantry") }}</RouterLink
          >
          <p v-else>{{ t("household.pantryWaiting") }}</p>
        </section>
        <section class="surface home-section">
          <h2>
            {{ t("household.members", { count: household.members.length }) }}
          </h2>
          <ul class="home-members">
            <li v-for="member in household.members" :key="member.id">
              <div>
                <strong>{{ member.email }}</strong><small>{{
                  t(
                    member.role === "OWNER"
                      ? "household.owner"
                      : "household.member",
                  )
                }}</small>
              </div>
              <button
                v-if="owner && member.role !== 'OWNER'"
                type="button"
                class="btn-secondary danger"
                :aria-label="t('household.removeFor', { email: member.email })"
                :disabled="busy"
                @click="confirm = member.id"
              >
                {{ t("household.remove") }}
              </button>
            </li>
          </ul>
        </section>
        <section v-if="owner" class="surface home-section">
          <h2>{{ t("household.invite") }}</h2>
          <p>{{ t("household.inviteHint") }}</p>
          <p v-if="household.invitationExpiresAt">
            {{
              t("shopping.guest.expiry", {
                date: date(household.invitationExpiresAt),
              })
            }}
          </p>
          <div class="home-actions">
            <button
              type="button"
              :disabled="busy || !canInvite"
              @click="home.invite"
            >
              {{
                t(
                  household.invitationExpiresAt
                    ? "shopping.members.replaceCode"
                    : "shopping.members.issueCode",
                )
              }}
            </button>
            <button
              v-if="household.invitationExpiresAt"
              type="button"
              class="btn-secondary"
              :disabled="busy"
              @click="home.revoke"
            >
              {{ t("shopping.members.cancelCode") }}
            </button>
          </div>
          <template v-if="link">
            <label for="household-invite-link">{{
              t("shopping.members.link")
            }}</label>
            <input
              id="household-invite-link"
              ref="inviteField"
              :value="link"
              readonly
              spellcheck="false"
            />
            <button type="button" class="btn-secondary" @click="copy">
              {{
                t(
                  copied
                    ? "shopping.members.linkCopied"
                    : "shopping.members.copyLink",
                )
              }}
            </button>
          </template>
        </section>
        <section class="surface home-section">
          <button
            type="button"
            class="btn-secondary danger"
            :disabled="busy"
            @click="confirm = owner ? 'disband' : 'leave'"
          >
            {{ t(owner ? "household.disband" : "household.leave") }}
          </button>
          <div v-if="confirm !== null" class="home-confirm">
            <p>
              {{
                t(
                  confirm === "disband"
                    ? "household.disbandConfirm"
                    : confirm === "leave"
                      ? "household.leaveConfirm"
                      : "household.removeConfirm",
                )
              }}
            </p>
            <div class="home-actions">
              <button
                type="button"
                class="btn-secondary"
                @click="confirm = null"
              >
                {{ t("shopping.cancel") }}
              </button>
              <button
                type="button"
                class="danger"
                :disabled="busy"
                @click="confirmAction"
              >
                {{ t("household.confirm") }}
              </button>
            </div>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.household-page {
  display: grid;
  gap: var(--space-3);
  width: min(100%, 42rem);
  margin-inline: auto;
}
.household-page h1,
.household-page h2,
.household-page p {
  margin: 0;
  overflow-wrap: anywhere;
}
.household-page p {
  color: var(--text-muted);
}
.home-section,
.home-form,
.home-confirm {
  display: grid;
  gap: var(--space-2);
}
.home-section {
  padding: var(--space-3);
}
.home-members {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: var(--space-2);
}
.home-members li {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  justify-content: space-between;
}
.home-members li div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.home-members small {
  display: block;
  color: var(--text-muted);
}
.home-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.home-section input {
  width: 100%;
}
.home-section button {
  min-height: 44px;
  margin: 0;
}
.danger {
  color: var(--danger);
  background: var(--surface);
  border-color: var(--danger);
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { invitationLink } from "../../shopping/householdInvitation";
import type { useShoppingWorkspace } from "../../shopping/useShoppingWorkspace";

const props = defineProps<{
  workspace: ReturnType<typeof useShoppingWorkspace>;
  disabled: boolean;
  household: boolean;
  archived: boolean;
  listName: string;
}>();
const { t } = useI18n();
const { memberState, inviteCode } = props.workspace;
const removeId = ref<number | null>(null);
const inviterName = ref("");
const validName = computed(
  () =>
    !inviterName.value.includes("@") && inviterName.value.trim().length <= 80,
);
const shareValue = computed(() =>
  inviteCode.value && props.household
    ? invitationLink(window.location.origin, inviteCode.value)
    : inviteCode.value,
);
const canShare = typeof navigator.share === "function";
async function shareLink(): Promise<void> {
  if (!shareValue.value) return;
  try {
    await navigator.share({ title: props.listName, url: shareValue.value });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError"))
      await copyCode();
  }
}
const membershipLimitReached = computed(
  () => (memberState.value?.members.length ?? 0) >= 10,
);
const clipboardStatus = ref<"copied" | "select" | null>(null);
watch(inviteCode, () => {
  clipboardStatus.value = null;
});
async function copyCode(): Promise<void> {
  const code = shareValue.value;
  if (!code || props.disabled) return;
  try {
    await navigator.clipboard.writeText(code);
    if (shareValue.value === code) clipboardStatus.value = "copied";
  } catch {
    if (shareValue.value === code) clipboardStatus.value = "select";
  }
}
async function removeMember(id: number): Promise<void> {
  if (!props.disabled && (await props.workspace.revokeMember(id)))
    removeId.value = null;
}
</script>

<template>
  <section
    class="member-panel surface"
    :aria-label="t('shopping.members.title')"
  >
    <h2>{{ t("shopping.members.titleFor", { name: listName }) }}</h2>
    <p>{{ t("shopping.members.hint") }}</p>
    <button
      v-if="!memberState"
      type="button"
      class="btn-secondary"
      :disabled="disabled"
      @click="workspace.loadMembers()"
    >
      {{ t("shopping.members.manage") }}
    </button>
    <template v-else>
      <label v-if="household && !archived">
        {{ t("shopping.members.inviterName") }}
        <input
          v-model="inviterName"
          maxlength="80"
          autocomplete="off"
          :disabled="disabled"
        />
        <small>{{ t("shopping.members.inviterNameHint") }}</small>
      </label>
      <div class="member-actions">
        <button
          v-if="!archived"
          type="button"
          :disabled="
            disabled || membershipLimitReached || (household && !validName)
          "
          @click="
            workspace.issueInvite(
              household ? inviterName.trim() || undefined : undefined,
            )
          "
        >
          {{
            t(
              memberState.invitationExpiresAt
                ? "shopping.members.replaceCode"
                : "shopping.members.issueCode",
            )
          }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :disabled="disabled"
          @click="workspace.loadMembers()"
        >
          {{ t("shopping.reload") }}
        </button>
        <button
          v-if="memberState.invitationExpiresAt"
          type="button"
          class="btn-secondary"
          :disabled="disabled"
          @click="workspace.cancelInvite()"
        >
          {{ t("shopping.members.cancelCode") }}
        </button>
      </div>
      <div v-if="inviteCode" class="invite-code">
        <label for="shopping-member-code">{{
          t(household ? "shopping.members.link" : "shopping.members.code")
        }}</label>
        <input
          id="shopping-member-code"
          type="text"
          readonly
          autocomplete="off"
          spellcheck="false"
          :value="shareValue"
        />
        <p>
          {{
            t(
              household
                ? "shopping.members.shareLink"
                : "shopping.members.shareCode",
            )
          }}
        </p>
        <button
          v-if="household && canShare"
          type="button"
          :disabled="disabled"
          @click="shareLink"
        >
          {{ t("shopping.members.sendLink") }}
        </button>
        <button
          type="button"
          class="btn-secondary"
          :disabled="disabled"
          @click="copyCode"
        >
          {{
            t(
              household
                ? "shopping.members.copyLink"
                : "shopping.members.copyCode",
            )
          }}
        </button>
        <p v-if="clipboardStatus === 'copied'" role="status">
          {{
            t(
              household
                ? "shopping.members.linkCopied"
                : "shopping.members.copied",
            )
          }}
        </p>
        <p v-else-if="clipboardStatus === 'select'" role="status">
          {{
            t(
              household
                ? "shopping.members.manualLinkCopy"
                : "shopping.members.manualCopy",
            )
          }}
        </p>
      </div>
      <p v-else-if="memberState.invitationExpiresAt">
        {{ t("shopping.members.inviteActive") }}
      </p>
      <h3>{{ t("shopping.members.roster") }}</h3>
      <p v-if="!memberState.members.length">
        {{ t("shopping.members.empty") }}
      </p>
      <ul v-else>
        <li v-for="member in memberState.members" :key="member.id">
          <span>{{ member.email }}</span>
          <button
            v-if="removeId !== member.id"
            type="button"
            class="btn-secondary"
            :disabled="disabled"
            :aria-label="
              t('shopping.members.revokeFor', { email: member.email })
            "
            @click="removeId = member.id"
          >
            {{ t("shopping.members.revoke") }}
          </button>
          <div v-else class="member-actions">
            <button
              type="button"
              class="btn-secondary"
              :disabled="disabled"
              @click="removeId = null"
            >
              {{ t("shopping.cancel") }}
            </button>
            <button
              type="button"
              :disabled="disabled"
              @click="removeMember(member.id)"
            >
              {{ t("shopping.members.confirmRevoke") }}
            </button>
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.member-panel {
  border-radius: 12px;
  padding: var(--space-3);
  display: grid;
  min-width: 0;
  gap: var(--space-2);
}
.member-panel h2,
.member-panel h3,
.member-panel p {
  margin: 0;
}
.member-panel h2 {
  font-size: 1.125rem;
  overflow-wrap: anywhere;
}
.member-panel label {
  display: grid;
  gap: var(--space-1);
}
.member-panel label input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
}
.member-panel label small {
  color: var(--text-muted);
}
.member-panel h3 {
  font-size: 1rem;
}
.member-panel p {
  color: var(--text-muted);
}
.member-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.member-panel button {
  min-height: 44px;
  margin: 0;
}
.invite-code {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}
.invite-code input {
  min-width: 0;
  width: 100%;
  min-height: 44px;
  padding: 8px;
  box-sizing: border-box;
  background: var(--surface);
  color: inherit;
  border: 1px solid var(--border);
  border-radius: 8px;
  font: inherit;
  user-select: all;
}
.member-panel ul {
  padding: 0;
  margin: 0;
}
.member-panel li {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-1);
  padding-block: 4px;
  border-bottom: 1px solid var(--border);
}
.member-panel li span {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>

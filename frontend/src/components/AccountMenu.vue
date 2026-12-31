<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useId } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { signOutAndLeave } from "../account/signOut";
import { landingPageUrl } from "../landingPage";
import AccountAvatar from "./AccountAvatar.vue";
import AppIcon from "./AppIcon.vue";
import NormalViewControl from "./NormalViewControl.vue";

/**
 * #173: the account menu at the avatar in the header. A disclosure with links and one
 * button, no role=menu. Below 480 px it is a bottom sheet that keeps the focus; from 480 px
 * a popover under the avatar that closes when the focus leaves it.
 */
defineProps<{
  initial: string;
  email: string | null;
  avatar?: string | null;
  adminConsole?: boolean;
  household?: boolean;
}>();

const { t, locale } = useI18n();
const router = useRouter();
const panelId = useId();
const open = ref(false);
const root = ref<HTMLElement | null>(null);
const button = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);

const sheetQuery =
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(max-width: 479.98px)")
    : null;
const isSheet = () => sheetQuery?.matches ?? false;

function close(focusButton: boolean): void {
  if (!open.value) return;
  open.value = false;
  if (focusButton) button.value?.focus();
}

async function toggle(): Promise<void> {
  if (open.value) {
    close(true);
    return;
  }
  open.value = true;
  await nextTick();
  panel.value?.querySelector<HTMLElement>("a, button")?.focus();
}

async function signOut(): Promise<void> {
  close(false);
  await signOutAndLeave(router);
}

function controls(): HTMLElement[] {
  return Array.from(
    panel.value?.querySelectorAll<HTMLElement>("a, button") ?? [],
  );
}

/** Sheet: Tab runs in a circle. Popover: Tab past the ends leaves it (see onFocusOut). */
function onKeydown(event: KeyboardEvent): void {
  if (!open.value || event.key !== "Tab" || !isSheet()) return;
  const items = controls();
  const first = items[0];
  const last = items[items.length - 1];
  if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  }
}

function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null;
  if (open.value && !isSheet() && next && !root.value?.contains(next)) {
    close(false);
  }
}

function closeOnEscape(event: KeyboardEvent): void {
  if (open.value && event.key === "Escape") close(true);
}

/** The page behind does not scroll while the menu is open; the menu itself may. */
function holdPage(event: Event): void {
  if (open.value && !panel.value?.contains(event.target as Node)) {
    event.preventDefault();
  }
}

onMounted(() => {
  document.addEventListener("keydown", closeOnEscape);
  document.addEventListener("wheel", holdPage, { passive: false });
  document.addEventListener("touchmove", holdPage, { passive: false });
});
onUnmounted(() => {
  document.removeEventListener("keydown", closeOnEscape);
  document.removeEventListener("wheel", holdPage);
  document.removeEventListener("touchmove", holdPage);
});
</script>

<template>
  <div
    ref="root"
    class="account-menu"
    @keydown="onKeydown"
    @focusout="onFocusOut"
  >
    <button
      ref="button"
      type="button"
      class="account-menu-button"
      :aria-label="t('nav.accountMenu')"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="panelId"
      @click="toggle"
    >
      <AccountAvatar
        :initial="initial"
        :avatar="avatar"
        style="--avatar-size: 44px"
      />
    </button>
    <div
      v-show="open"
      class="account-menu-scrim"
      @mousedown.prevent
      @click="close(true)"
    ></div>
    <div
      v-show="open"
      :id="panelId"
      ref="panel"
      role="region"
      class="account-menu-panel"
      :aria-label="t('nav.accountMenu')"
    >
      <span class="account-menu-grip" aria-hidden="true"></span>
      <div class="account-menu-head">
        <AccountAvatar :initial="initial" :avatar="avatar" />
        <span class="account-menu-email">{{ email }}</span>
      </div>
      <RouterLink :to="{ name: 'account' }" @click="close(false)">
        <span class="menu-tile menu-tile-violet">
          <AppIcon name="user" :size="18" />
        </span>
        <span>{{ t("nav.account") }}</span>
      </RouterLink>
      <RouterLink
        v-if="household === true"
        :to="{ name: 'household' }"
        @click="close(false)"
      >
        <span class="menu-tile menu-tile-green">
          <AppIcon name="users" :size="18" />
        </span>
        <span>{{ t("household.title") }}</span>
      </RouterLink>
      <RouterLink
        v-if="adminConsole === true"
        :to="{ name: 'admin' }"
        @click="close(false)"
      >
        <span class="menu-tile menu-tile-violet">
          <AppIcon name="shield" :size="18" />
        </span>
        <span>{{ t("pages.admin.title") }}</span>
      </RouterLink>
      <NormalViewControl v-if="open" />
      <RouterLink :to="{ name: 'help' }" @click="close(false)">
        <span class="menu-tile menu-tile-violet">
          <AppIcon name="book" :size="18" />
        </span>
        <span>{{ t("nav.help") }}</span>
      </RouterLink>
      <RouterLink :to="{ name: 'privacy' }" @click="close(false)">
        <span class="menu-tile menu-tile-green">
          <AppIcon name="shield" :size="18" />
        </span>
        <span>{{ t("nav.privacy") }}</span>
      </RouterLink>
      <RouterLink :to="{ name: 'imprint' }" @click="close(false)">
        <span class="menu-tile menu-tile-violet">
          <AppIcon name="file-text" :size="18" />
        </span>
        <span>{{ t("nav.imprint") }}</span>
      </RouterLink>
      <!-- A new tab, so unsaved input in the app is not lost. -->
      <a
        :href="landingPageUrl(locale)"
        target="_blank"
        rel="noopener"
        :aria-label="t('nav.aboutNewTab')"
        @click="close(false)"
      >
        <span class="menu-tile menu-tile-green">
          <AppIcon name="globe" :size="18" />
        </span>
        <span>{{ t("nav.about") }}</span>
      </a>
      <hr />
      <button type="button" @click="signOut">
        <span class="menu-tile menu-tile-orange">
          <AppIcon name="log-out" :size="18" />
        </span>
        <span>{{ t("account.logout") }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* 44 px at the right edge; the gap to the edge is 16 px at every width. */
.account-menu {
  position: relative;
  z-index: 45;
  flex: none;
  width: 44px;
  height: 44px;
  margin-right: calc(16px - var(--header-edge, 16px));
}
.account-menu-button {
  display: block;
  width: 44px;
  height: 44px;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: pointer;
}
.account-menu-button:hover:not(:disabled) {
  background: none;
}
.account-menu-button:hover .account-avatar {
  background: var(--violet-dark);
}
/* Under the header's buttons, over everything else; clicks on it close the menu. It works
   because the always sticky header is a stacking context of its own. */
.account-menu-scrim {
  position: fixed;
  inset: 0;
  z-index: -1;
  background: transparent;
}
.account-menu-panel {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  box-sizing: border-box;
  width: 264px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-1) 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-card, 12px);
  background: var(--surface);
  box-shadow: 0 8px 28px rgb(0 0 0 / 22%);
}
.account-menu-grip {
  display: none;
}
.account-menu-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-3) var(--space-2);
}
.account-menu-email {
  max-width: 100%;
  font-size: 0.875rem;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.account-menu-panel a,
.account-menu-panel button {
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  width: 100%;
  min-height: 48px;
  margin: 0;
  padding: 0 var(--space-3);
  border: 0;
  border-radius: 0;
  background: none;
  color: var(--text);
  font: inherit;
  font-size: 16px;
  font-weight: 400;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.account-menu-panel a:hover,
.account-menu-panel button:hover:not(:disabled) {
  background: #efe7f8;
}
.menu-tile {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
}
.menu-tile-violet {
  background: #f1e9f7;
  color: #6b4c9a;
}
.menu-tile-green {
  background: #eaf3dc;
  color: #3f6b12;
}
.menu-tile-orange {
  background: #fff0e4;
  color: #8a3f0c;
}
.account-menu-panel hr {
  margin: var(--space-1) 0;
  border: 0;
  border-top: 1px solid var(--border);
}
/* Also after a click: the menu moves the focus by script and must show where it is. */
.account-menu-panel :focus {
  outline: 3px solid var(--violet);
  outline-offset: -3px;
}
@media (max-width: 479.98px) {
  .account-menu-scrim {
    background: rgb(0 0 0 / 40%);
  }
  .account-menu-panel {
    position: fixed;
    inset: auto 0 0 0;
    width: auto;
    max-height: 70vh;
    padding-bottom: env(safe-area-inset-bottom);
    border-width: 1px 0 0;
    border-radius: 16px 16px 0 0;
  }
  .account-menu-grip {
    display: block;
    width: 40px;
    height: 4px;
    margin: var(--space-2) auto 0;
    border-radius: 2px;
    background: var(--border);
  }
}
</style>

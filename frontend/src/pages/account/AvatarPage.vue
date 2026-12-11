<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { useI18n } from "vue-i18n";
import { FIGURES } from "../../account/avatars";
import { useSession, type Avatar } from "../../account/useSession";
import OfflineHint from "../../offline/OfflineHint.vue";
import { writesBlocked } from "../../offline/offlineStatus";

/**
 * #174: the choice of the account's avatar. Choosing saves at once (no save button), the
 * focus stays on the figure and the header circle follows. Offline the choice is disabled.
 */
const { t } = useI18n();
const session = useSession();
const initial = () =>
  (session.email.value || "?").charAt(0).toLocaleUpperCase();

const root = ref<HTMLElement | null>(null);
const saved = ref(false);
const failed = ref(false);
let hideTimer: ReturnType<typeof setTimeout> | undefined;

function radio(code: Avatar): HTMLInputElement | null {
  return (
    root.value?.querySelector<HTMLInputElement>(
      `input[value="${code ?? ""}"]`,
    ) ?? null
  );
}

async function choose(code: Avatar): Promise<void> {
  clearTimeout(hideTimer);
  saved.value = false;
  failed.value = false;
  const outcome = await session.setAvatar(code);
  if (outcome.ok) {
    saved.value = true;
    hideTimer = setTimeout(() => (saved.value = false), 4000);
    return;
  }
  // A missing connection is left to the offline hint; other failures say so here.
  failed.value = true;
  await nextTick();
  radio(session.avatar.value)?.focus();
}

onMounted(async () => {
  await nextTick();
  radio(session.avatar.value)?.focus();
});
onBeforeUnmount(() => clearTimeout(hideTimer));
</script>

<template>
  <div ref="root" class="avatar-page">
    <RouterLink :to="{ name: 'account' }" class="back">
      {{ t("avatar.back") }}
    </RouterLink>
    <h1>{{ t("pages.avatar.title") }}</h1>
    <!--
      The slot is as high as the longest hint at this width: invisible copies of both
      languages share its grid cell, so the grid below never moves (also with larger text).
    -->
    <div class="hint-slot">
      <OfflineHint v-if="writesBlocked" role="status">
        {{ t("avatar.offline") }}
      </OfflineHint>
      <OfflineHint
        v-for="locale in ['de', 'en']"
        :key="locale"
        class="ghost"
        aria-hidden="true"
      >
        <span :data-text="t('avatar.offline', {}, { locale })"></span>
      </OfflineHint>
    </div>
    <fieldset class="avatar-group">
      <legend class="visually-hidden">{{ t("avatar.group") }}</legend>
      <div class="grid">
        <div v-for="figure in FIGURES" :key="figure.code" class="tile">
          <input
            :id="`avatar-${figure.code}`"
            type="radio"
            name="avatar"
            :value="figure.code"
            :checked="session.avatar.value === figure.code"
            :disabled="writesBlocked"
            @change="choose(figure.code)"
          />
          <label :for="`avatar-${figure.code}`">
            <img
              :src="figure.src"
              alt=""
              width="192"
              height="192"
              loading="eager"
            />
            <span class="name">{{ figure.name }}</span>
          </label>
        </div>
        <div class="tile">
          <input
            id="avatar-initial"
            type="radio"
            name="avatar"
            value=""
            :checked="session.avatar.value === null"
            :disabled="writesBlocked"
            @change="choose(null)"
          />
          <label for="avatar-initial">
            <span class="letter" aria-hidden="true">{{ initial() }}</span>
            <span class="name">{{ t("avatar.initial") }}</span>
          </label>
        </div>
      </div>
    </fieldset>
    <!-- Reserved space under the grid for the status and the error. -->
    <div class="message-slot">
      <p role="status" class="saved">
        {{ saved ? t("avatar.saved") : "" }}
      </p>
      <p v-if="failed" role="alert" class="failed">
        {{ t("avatar.failed") }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.avatar-page {
  max-width: 680px;
  margin: 0 auto;
}
h1 {
  margin-bottom: var(--space-2);
}
.back {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}
.hint-slot {
  display: grid;
  margin-bottom: var(--space-2);
}
.hint-slot :deep(.offline-hint) {
  grid-area: 1 / 1;
  margin: 0;
}
.hint-slot :deep(.offline-hint.ghost) {
  visibility: hidden;
}
.hint-slot :deep(.ghost span span::before) {
  content: attr(data-text);
}
.avatar-group {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
@media (min-width: 480px) {
  .grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
}
@media (min-width: 768px) {
  .grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 12px;
  }
}
.tile {
  position: relative;
}
/* The radio stays focusable and in the accessibility tree; the label is the visible tile. */
.tile input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.tile label {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  box-sizing: border-box;
  min-height: 112px;
  padding: 8px 0;
  border: 0;
  box-shadow: inset 0 0 0 3px var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  white-space: nowrap;
}
.tile img,
.tile .letter {
  width: 72px;
  height: 72px;
  flex: none;
}
.tile .letter {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border-radius: 50%;
  background: var(--violet);
  color: #fff;
  font-size: 2rem;
  font-weight: 700;
}
.tile .name {
  font-size: 1rem;
  line-height: 1.2;
}
.tile input:checked + label {
  box-shadow: inset 0 0 0 3px var(--violet);
}
/* A check mark besides the border, so the choice is not only a colour. */
.tile input:checked + label::after {
  content: "✓" / "";
  position: absolute;
  top: 4px;
  right: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--violet);
  color: #fff;
  font-size: 0.9rem;
  font-weight: 700;
}
.tile input:focus-visible + label {
  outline: 3px solid var(--violet-dark);
  outline-offset: 2px;
}
.tile input:disabled {
  cursor: default;
}
.tile input:disabled + label img,
.tile input:disabled + label .letter {
  opacity: 0.6;
}
.message-slot {
  min-height: 4rem;
  margin-top: var(--space-3);
}
.message-slot p {
  margin: 0 0 var(--space-2);
}
.failed {
  color: var(--danger);
}
</style>

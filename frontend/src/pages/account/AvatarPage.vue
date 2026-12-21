<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { FIGURES } from "../../account/avatars";
import { markAvatarReturn } from "../../account/avatarReturn";
import { useSession, type Avatar } from "../../account/useSession";
import OfflineHint from "../../offline/OfflineHint.vue";
import { writesBlocked } from "../../offline/offlineStatus";
import { setNotice } from "../../notice";

/**
 * #174: the choice of the account's avatar. Choosing only changes the preview; "Apply"
 * saves and returns to the account page, "Cancel", Escape and browser back discard.
 */
const { t } = useI18n();
const router = useRouter();
const session = useSession();
const initial = computed(() =>
  (session.email.value || "?").charAt(0).toLocaleUpperCase(),
);

const selected = ref<Avatar>(session.avatar.value);
const touched = ref(false);
const saving = ref(false);
const failed = ref(false);
/** Name and saying for the screen reader; empty until the first change. */
const announcement = ref("");
const root = ref<HTMLElement | null>(null);

// The saved figure may arrive after the page opened (reload); follow it until the first pick.
watch(
  () => session.avatar.value,
  (saved) => {
    if (!touched.value && !saving.value) selected.value = saved;
  },
);

type Option = { code: Avatar; key: string; src?: string };
const options: Option[] = [
  ...FIGURES.map((f) => ({ code: f.code as Avatar, key: f.code, src: f.src })),
  { code: null, key: "initial" },
];
const current = computed(
  () => options.find((o) => o.code === selected.value) ?? options[9],
);
const changed = computed(() => selected.value !== session.avatar.value);
const canApply = computed(
  () => changed.value && !saving.value && !writesBlocked.value,
);

function name(o: Option): string {
  return t(`avatar.figures.${o.key}.name`);
}
function saying(o: Option): string {
  return t(`avatar.figures.${o.key}.saying`);
}

function choose(o: Option): void {
  touched.value = true;
  failed.value = false;
  selected.value = o.code;
  announcement.value = `${name(o)}. ${saying(o)}`;
}

function leave(): void {
  markAvatarReturn();
  void router.push({ name: "account" });
}

async function apply(): Promise<void> {
  if (!canApply.value) return;
  saving.value = true;
  failed.value = false;
  const outcome = await session.setAvatar(selected.value);
  saving.value = false;
  if (outcome.ok) {
    setNotice("avatar.saved");
    leave();
    return;
  }
  failed.value = true;
  await nextTick();
  root.value
    ?.querySelector<HTMLInputElement>("input[type=radio]:checked")
    ?.focus();
}

function onKey(event: KeyboardEvent): void {
  if (event.key === "Escape" && !saving.value) leave();
}

onMounted(async () => {
  document.addEventListener("keydown", onKey);
  await nextTick();
  root.value
    ?.querySelector<HTMLInputElement>("input[type=radio]:checked")
    ?.focus();
});
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>

<template>
  <div ref="root" class="avatar-page back-clear">
    <h1>{{ t("pages.avatar.title") }}</h1>
    <div
      class="preview"
      :class="{ letter: !current.src }"
      data-testid="preview"
    >
      <img
        v-if="current.src"
        :src="current.src"
        alt=""
        width="192"
        height="192"
      />
      <span v-else aria-hidden="true">{{ initial }}</span>
    </div>
    <p class="preview-name">{{ name(current) }}</p>
    <p class="preview-saying">{{ saying(current) }}</p>
    <p class="visually-hidden" role="status" aria-live="polite">
      {{ announcement }}
    </p>

    <fieldset class="avatar-group">
      <legend class="visually-hidden">{{ t("avatar.group") }}</legend>
      <div class="grid">
        <div v-for="o in options" :key="o.key" class="tile">
          <input
            :id="`avatar-${o.key}`"
            type="radio"
            name="avatar"
            :value="o.code ?? ''"
            :aria-label="name(o)"
            :checked="selected === o.code"
            :disabled="saving"
            @change="choose(o)"
          />
          <label :for="`avatar-${o.key}`">
            <img
              v-if="o.src"
              :src="o.src"
              alt=""
              width="192"
              height="192"
              loading="eager"
            />
            <span v-else class="letter" aria-hidden="true">{{ initial }}</span>
          </label>
        </div>
      </div>
    </fieldset>

    <!-- Reserved: invisible copies of the longest texts keep the buttons in place. -->
    <div class="message-slot">
      <div class="messages">
        <OfflineHint v-if="writesBlocked" role="status">
          {{ t("avatar.offline") }}
        </OfflineHint>
        <p v-if="failed" role="alert" class="failed">
          {{ t("avatar.failed") }}
        </p>
      </div>
      <template v-for="locale in ['de', 'en']" :key="locale">
        <OfflineHint class="ghost" aria-hidden="true">
          {{ t("avatar.offline", {}, { locale }) }}
        </OfflineHint>
        <p class="ghost failed-ghost" aria-hidden="true">
          {{ t("avatar.failed", {}, { locale }) }}
        </p>
      </template>
    </div>

    <div class="buttons">
      <button type="button" class="cancel" @click="leave">
        {{ t("avatar.cancel") }}
      </button>
      <button type="button" class="apply" :disabled="!canApply" @click="apply">
        {{ t("avatar.apply") }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.avatar-page {
  --preview: 136px;
  --tile: max(52px, 2.5rem);
  max-width: 520px;
  margin: 0 auto;
  text-align: center;
}
@media (min-width: 360px) {
  .avatar-page {
    --preview: 150px;
    --tile: max(56px, 2.5rem);
  }
}
@media (min-width: 480px) {
  .avatar-page {
    --preview: 180px;
    --tile: max(64px, 2.5rem);
  }
}
h1 {
  margin: 4px 0 var(--space-2);
  font-size: 1.4rem;
}
.preview {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: var(--preview);
  height: var(--preview);
  margin: 0 auto var(--space-2);
  border: 4px solid var(--violet);
  border-radius: 999px;
  background: var(--surface);
}
.preview img {
  /* 82 % of the circle's width, in the 4 px border box. */
  width: calc(var(--preview) * 0.82);
  height: calc(var(--preview) * 0.82);
  object-fit: contain;
}
.preview.letter {
  background: var(--violet);
  color: #fff;
  font-size: calc(var(--preview) * 0.45);
  font-weight: 700;
  line-height: 1;
}
.preview-name,
.preview-saying {
  margin: 0;
  overflow-wrap: anywhere;
}
.preview-name {
  min-height: 1.4em;
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.4;
}
.preview-saying {
  /* Room for two lines, so choosing moves nothing. */
  min-height: 2.8em;
  margin-bottom: var(--space-2);
  font-size: 1rem;
  line-height: 1.4;
  color: var(--text);
}
.avatar-group {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  /* 4 tiles per row below 480 px, 5 from there, 3 when the text is doubled. */
  max-width: calc(4 * var(--tile) + 3 * 8px);
  margin: 0 auto;
}
@media (min-width: 480px) {
  .grid {
    gap: 10px;
    max-width: calc(5 * var(--tile) + 4 * 10px);
  }
}
.tile {
  position: relative;
  width: var(--tile);
  height: var(--tile);
}
/* The radio stays focusable and in the accessibility tree; the label is the visible tile. */
.tile input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.tile label {
  position: absolute;
  inset: 0;
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border-radius: 999px;
  background: var(--surface);
  box-shadow: inset 0 0 0 2px var(--border);
}
.tile img {
  width: 78%;
  height: 78%;
  object-fit: contain;
}
.tile .letter {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 78%;
  height: 78%;
  border-radius: 999px;
  background: var(--violet);
  color: #fff;
  font-size: calc(var(--tile) * 0.4);
  font-weight: 700;
  line-height: 1;
}
.tile input:checked + label {
  box-shadow: inset 0 0 0 3px var(--violet);
}
/* A check mark besides the border, so the choice is not only a colour. */
.tile input:checked + label::after {
  content: "✓" / "";
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: var(--violet);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
}
/* The focus ring lies inside the tile, so it never sticks out of the card. */
.tile input:focus-visible + label {
  outline: 3px solid var(--violet-dark);
  outline-offset: -3px;
}
.tile input:disabled {
  cursor: default;
}
.tile input:disabled + label img,
.tile input:disabled + label .letter {
  opacity: 0.6;
}
.message-slot {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  margin-top: var(--space-2);
  text-align: left;
}
.message-slot > * {
  grid-area: 1 / 1;
  margin: 0;
}
.messages {
  align-self: start;
  z-index: 1;
}
.messages > *,
.message-slot :deep(.offline-hint),
.failed-ghost {
  margin: 0;
}
.ghost {
  visibility: hidden;
}
.failed {
  color: var(--danger);
}
.buttons {
  display: flex;
  /* When the text is doubled they do not fit in one row: they stack, "Apply" on top. */
  flex-flow: row wrap-reverse;
  gap: var(--space-2);
  margin-top: var(--space-1);
}
.buttons button {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  white-space: nowrap;
  font-size: 0.9375rem;
}
.apply {
  flex: 2 1 0;
  min-width: min(10rem, 100%);
  min-height: 48px;
  background: var(--violet);
  color: #fff;
}
.apply:hover:not(:disabled) {
  background: var(--violet-dark);
}
.cancel {
  flex: 1 1 0;
  min-width: min(5rem, 100%);
}
</style>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import AppIcon from "../../components/AppIcon.vue";
import { useI18n } from "vue-i18n";
import { useShoppingGuestLink } from "../../shopping/useShoppingGuestLink";

const props = defineProps<{
  listId: number;
  enabled: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ active: [value: boolean] }>();
const { t, locale } = useI18n();
const link = useShoppingGuestLink(
  () => props.listId,
  () => props.enabled,
  () => window.location.origin,
);
const { active, url, busy, expiresAt, failure } = link;
const copied = ref(false);
const validForHours = ref<72 | 168 | 720>(72);
const input = ref<HTMLInputElement | null>(null);
watch(active, (value) => emit("active", value), { immediate: true });
watch(url, () => {
  copied.value = false;
});
onMounted(() => void link.load());
async function copyLink(): Promise<void> {
  const current = url.value;
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current);
    if (url.value === current) copied.value = true;
  } catch {
    input.value?.select();
  }
}
const canShare = typeof navigator.share === "function";
async function shareLink(): Promise<void> {
  const current = url.value;
  if (!current) return;
  try {
    await navigator.share({ title: t("shopping.guest.title"), url: current });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError"))
      await copyLink();
  }
}
function date(value: string): string {
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
</script>

<template>
  <section v-if="enabled || active" class="guest-share surface">
    <h2>{{ t("shopping.guest.share") }}</h2>
    <p>{{ t("shopping.guest.shareHint") }}</p>
    <p v-if="active && expiresAt">
      {{ t("shopping.guest.expiry", { date: date(expiresAt) }) }}
    </p>
    <p v-if="failure" role="alert">{{ t("shopping.guest.ownerError") }}</p>
    <label v-if="url" class="guest-share-url">
      {{ t("shopping.guest.linkLabel") }}
      <input ref="input" type="text" readonly :value="url" spellcheck="false" />
    </label>
    <label v-if="enabled && !url">
      {{ t("shopping.guest.duration") }}
      <select v-model.number="validForHours" :disabled="disabled || busy">
        <option :value="72">
          {{ t("shopping.guest.days", { count: 3 }) }}
        </option>
        <option :value="168">
          {{ t("shopping.guest.days", { count: 7 }) }}
        </option>
        <option :value="720">
          {{ t("shopping.guest.days", { count: 30 }) }}
        </option>
      </select>
    </label>
    <div class="guest-share-actions">
      <button v-if="url && canShare" type="button" @click="shareLink">
        <AppIcon name="share" :size="18" />
        {{ t("shopping.guest.nativeShare") }}
      </button>
      <button v-if="url" type="button" class="btn-secondary" @click="copyLink">
        {{ t(copied ? "shopping.guest.copied" : "shopping.guest.copy") }}
      </button>
      <button
        v-if="enabled && !url && !failure"
        type="button"
        :disabled="disabled || busy"
        @click="link.issue(validForHours)"
      >
        {{ t(active ? "shopping.guest.replace" : "shopping.guest.create") }}
      </button>
      <button
        v-if="active"
        type="button"
        class="btn-secondary"
        :disabled="disabled || busy"
        @click="link.revoke"
      >
        {{ t("shopping.guest.revoke") }}
      </button>
      <button
        v-if="failure"
        type="button"
        class="btn-secondary"
        :disabled="disabled || busy"
        @click="link.load"
      >
        {{ t("shopping.reload") }}
      </button>
    </div>
    <p v-if="active && !enabled">{{ t("shopping.guest.disabled") }}</p>
  </section>
</template>

<style scoped>
.guest-share {
  padding: var(--space-3);
  display: grid;
  gap: var(--space-2);
}
.guest-share h2,
.guest-share p {
  margin: 0;
  overflow-wrap: anywhere;
}
.guest-share h2 {
  font-size: 1.125rem;
}
.guest-share p {
  color: var(--text-muted);
}
.guest-share-url {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.guest-share-url input {
  width: 100%;
}
.guest-share-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>

<script setup lang="ts">
import { computed, onUnmounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { request } from "../../api/client";
import { useAdminAccess } from "../../account/useAdminAccess";
import { sessionRevision, useSession } from "../../account/useSession";
import { writesBlocked } from "../../offline/offlineStatus";
import {
  createAdminUserDirectory,
  validUserQuery,
} from "../../account/useAdminUserDirectory";
import {
  canManageExperienceTargets,
  MAX_TARGETS,
} from "../../account/experienceFlags";
import en from "../../i18n/experience-flags/en.json";
import de from "../../i18n/experience-flags/de.json";

const props = defineProps<{ modelValue: number[]; disabled: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: number[]] }>();
const { t: targetText } = useI18n({ useScope: "local", messages: { de, en } });
const id = useId();
const { permissions, allowed } = useAdminAccess();
const session = useSession();
const directory = createAdminUserDirectory(
  session,
  permissions,
  (q, limit) => request("get", "/admin/users", { query: { q, limit } }),
  sessionRevision,
  writesBlocked,
);
const { rows, loading, status, truncated, invalidate } = directory;
const query = ref("");
const valid = computed(() => validUserQuery(query.value));
const canEdit = computed(
  () =>
    !props.disabled &&
    allowed.value &&
    directory.allowed.value &&
    canManageExperienceTargets(permissions.value),
);
function clear() {
  query.value = "";
  invalidate();
}
watch(query, invalidate, { flush: "sync" });
watch([permissions, sessionRevision, writesBlocked], clear, { flush: "sync" });
onUnmounted(clear);

async function search() {
  if (canEdit.value && valid.value && !loading.value)
    await directory.search(query.value);
}
function remove(target: number) {
  if (canEdit.value && props.modelValue.includes(target))
    emit(
      "update:modelValue",
      props.modelValue.filter((id) => id !== target),
    );
}
function toggle(target: number) {
  if (
    !canEdit.value ||
    status.value !== "ready" ||
    !rows.value.some((user) => user.accountId === target)
  )
    return;
  if (props.modelValue.includes(target)) {
    remove(target);
  } else if (props.modelValue.length < MAX_TARGETS) {
    emit(
      "update:modelValue",
      [...props.modelValue, target].sort((a, b) => a - b),
    );
  }
}
function targetDisabled(target: number) {
  return (
    !canEdit.value ||
    (!props.modelValue.includes(target) &&
      props.modelValue.length >= MAX_TARGETS)
  );
}
function targetLabel(target: number) {
  const match = rows.value.find((row) => row.accountId === target);
  return match ? match.email : targetText("targetId", { id: target });
}
</script>

<template>
  <div class="experience-target-picker">
    <p>
      {{
        targetText("selectedCount", {
          count: modelValue.length,
          max: MAX_TARGETS,
        })
      }}
    </p>
    <ul v-if="modelValue.length" class="experience-target-picker__members">
      <li v-for="target in modelValue" :key="target">
        <span>{{ targetLabel(target) }}</span>
        <button
          type="button"
          class="btn-secondary"
          :aria-label="
            targetText('removeTarget', { target: targetLabel(target) })
          "
          :disabled="!canEdit"
          @click="remove(target)"
        >
          {{ targetText("remove") }}
        </button>
      </li>
    </ul>
    <label :for="id + '-search'">{{ targetText("searchLabel") }}</label>
    <form class="experience-target-picker__search" @submit.prevent="search">
      <input
        :id="id + '-search'"
        v-model="query"
        type="search"
        autocomplete="off"
        maxlength="254"
        :disabled="!canEdit"
      />
      <button
        type="submit"
        class="btn-secondary"
        :disabled="!canEdit || !valid || loading"
      >
        {{ targetText("search") }}
      </button>
    </form>
    <p v-if="status === 'loading'" role="status">{{ targetText("loading") }}</p>
    <p v-else-if="status === 'unavailable'" role="status">
      {{ targetText("searchError") }}
    </p>
    <p v-else-if="status === 'ready' && !rows.length" role="status">
      {{ targetText("noMatches") }}
    </p>
    <ul
      v-if="status === 'ready' && rows.length"
      class="experience-target-picker__results"
    >
      <li v-for="user in rows" :key="user.accountId">
        <label>
          <input
            type="checkbox"
            :checked="modelValue.includes(user.accountId)"
            :disabled="targetDisabled(user.accountId)"
            @change="toggle(user.accountId)"
          />
          <span>{{ user.email }}</span>
        </label>
      </li>
    </ul>
    <p v-if="truncated">{{ targetText("searchLimited") }}</p>
  </div>
</template>

<style scoped>
.experience-target-picker {
  display: grid;
  gap: 0.5rem;
  margin-block: 0.5rem 1rem;
}
.experience-target-picker__search,
.experience-target-picker__members li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.experience-target-picker__members,
.experience-target-picker__results {
  display: grid;
  gap: 0.5rem;
  list-style: none;
  padding: 0;
  margin: 0;
}
.experience-target-picker__members span,
.experience-target-picker__results span {
  overflow-wrap: anywhere;
}
.experience-target-picker__results label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.experience-target-picker__search input {
  flex: 1;
  min-width: 0;
}
</style>

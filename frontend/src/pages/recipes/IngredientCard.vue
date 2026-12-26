<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from "vue";
import { useI18n } from "vue-i18n";
import AppIcon from "../../components/AppIcon.vue";
import TrashIcon from "../../components/TrashIcon.vue";
import { MAX_QUANTITY_LENGTH } from "../../recipes/quantity";
import { openPills } from "./openPills";

/**
 * One ingredient as a small card, shared by the recipe form and "Zutaten bearbeiten": name
 * and remove button on top, below it the labelled fields Menge (2/5) and Einheit (3/5).
 * Einheit is a free field with suggestion pills while it has the focus (combobox: arrow keys
 * highlight a pill, Enter takes it). The API stores one text; the parents join the two fields.
 */
const props = defineProps<{
  ingredientId: number;
  name: string;
  amount: string;
  unit: string;
  /** Amount and unit together are too long. */
  invalid?: boolean;
  compact?: boolean;
}>();
const emit = defineEmits<{
  "update:amount": [value: string];
  "update:unit": [value: string];
  remove: [];
}>();
const { t } = useI18n({ useScope: "global" });
const detailsOpen = ref(!props.compact);
function toggleDetails() {
  detailsOpen.value = !detailsOpen.value;
  if (!detailsOpen.value) close();
}

const UNITS = [
  "g",
  "kg",
  "ml",
  "l",
  "piece",
  "tbsp",
  "tsp",
  "pinch",
  "pack",
  "bunch",
] as const;
const pills = computed(() =>
  UNITS.map((key) => ({ key, label: t(`recipes.units.${key}`) })),
);

const uid = useId();
const pillsId = `${uid}-pills`;
const pillId = (key: string) => `${uid}-pill-${key}`;
const unitField = ref<HTMLInputElement | null>(null);
const pillBox = ref<HTMLElement | null>(null);

/**
 * Pills show while the unit field or one of the pills has the focus; only one card at a time.
 * They close a moment after the focus left, so a click on Save right below is not lost when
 * the page moves up under the pointer.
 */
const open = computed(() => openPills.value === uid);
const anyOpen = computed(() => openPills.value !== null);
/** Closed because the focus went into another field: no fade, the pills are gone at once. */
const instant = ref(false);
let closing: ReturnType<typeof setTimeout> | undefined;
function close(): void {
  clearTimeout(closing);
  if (openPills.value === uid) openPills.value = null;
  active.value = -1;
}
onBeforeUnmount(close);
/** Index of the pill highlighted with the arrow keys, -1 for none. */
const active = ref(-1);

function inGroup(el: EventTarget | null): boolean {
  return (
    el !== null &&
    (el === unitField.value ||
      (el instanceof Node && !!pillBox.value?.contains(el)))
  );
}
function onFocusIn(event: FocusEvent): void {
  clearTimeout(closing);
  instant.value = false;
  if (inGroup(event.target)) openPills.value = uid;
  else close();
}
function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget;
  if (inGroup(next)) return;
  // Into another field: close at once. Elsewhere (Save, a tap on the page) after a moment.
  if (next instanceof HTMLInputElement || next instanceof HTMLTextAreaElement) {
    instant.value = true;
    close();
    return;
  }
  clearTimeout(closing);
  closing = setTimeout(close, 250);
}

function choose(label: string): void {
  emit("update:unit", label);
}
function onUnitKey(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    if (open.value) event.preventDefault();
    close();
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    if (open.value && active.value >= 0)
      choose(pills.value[active.value].label);
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  openPills.value = uid;
  const step = event.key === "ArrowDown" ? 1 : -1;
  const count = pills.value.length;
  active.value = (active.value + step + count) % count;
}
const activeId = computed(() =>
  open.value && active.value >= 0
    ? pillId(pills.value[active.value].key)
    : undefined,
);
</script>

<template>
  <li
    class="ingredient-card recipe-ingredient-line"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
  >
    <div class="ic-box">
      <div class="ic-grid" :class="{ 'ic-grid--compact': compact }">
        <p :id="`name-${ingredientId}`" class="ic-name recipe-ingredient-name">
          {{ name }}
        </p>
        <button
          v-if="compact"
          type="button"
          class="btn-secondary ic-details-toggle"
          :aria-expanded="detailsOpen"
          @click="toggleDetails"
        >
          {{
            t(
              detailsOpen
                ? "quickIngredients.hideDetails"
                : "quickIngredients.details",
            )
          }}
          <span v-if="!detailsOpen && (amount || unit)">{{
            ": " + [amount, unit].filter(Boolean).join(" ")
          }}</span>
        </button>
        <div v-show="detailsOpen" class="ic-fields">
          <div class="ic-field">
            <span class="ic-label" aria-hidden="true">{{
              t("recipes.form.amount")
            }}</span>
            <label :for="`amount-${ingredientId}`" class="visually-hidden">{{
              t("recipes.detail.amountFor", { name })
            }}</label>
            <input
              :id="`amount-${ingredientId}`"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              :maxlength="MAX_QUANTITY_LENGTH"
              :value="amount"
              :placeholder="t('recipes.form.amountPlaceholder')"
              :aria-invalid="invalid ? 'true' : undefined"
              @input="
                emit('update:amount', ($event.target as HTMLInputElement).value)
              "
              @keydown.enter.prevent
            />
          </div>
          <div class="ic-field ic-unit">
            <span class="ic-label" aria-hidden="true">{{
              t("recipes.form.unit")
            }}</span>
            <label :for="`unit-${ingredientId}`" class="visually-hidden">{{
              t("recipes.detail.unitFor", { name })
            }}</label>
            <input
              :id="`unit-${ingredientId}`"
              ref="unitField"
              type="text"
              role="combobox"
              autocomplete="off"
              aria-autocomplete="none"
              :aria-expanded="open"
              :aria-controls="pillsId"
              :aria-activedescendant="activeId"
              :maxlength="MAX_QUANTITY_LENGTH"
              :value="unit"
              :placeholder="t('recipes.form.unitPlaceholder')"
              :aria-invalid="invalid ? 'true' : undefined"
              @input="
                emit('update:unit', ($event.target as HTMLInputElement).value)
              "
              @keydown="onUnitKey"
            />
            <AppIcon class="ic-chevron" name="chevron-down" :size="20" />
          </div>
        </div>
        <div
          v-show="detailsOpen"
          class="ic-pills-wrap"
          :class="{
            'ic-pills-open': open,
            'ic-pills-instant': !open && (anyOpen || instant),
          }"
        >
          <div
            :id="pillsId"
            ref="pillBox"
            class="ic-pills"
            role="group"
            :aria-label="t('recipes.form.unitSuggestions')"
          >
            <div class="ic-pills-in">
              <!-- mousedown keeps the focus in the field, so the pills stay until one is chosen. -->
              <button
                v-for="(pill, index) in pills"
                :id="pillId(pill.key)"
                :key="pill.key"
                type="button"
                class="ic-pill"
                tabindex="-1"
                :class="{ 'ic-pill-active': index === active }"
                :aria-pressed="unit.trim() === pill.label ? 'true' : 'false'"
                @mousedown.prevent
                @click="choose(pill.label)"
              >
                {{ pill.label }}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="ic-remove"
          :aria-label="t('recipes.form.remove', { name })"
          @click="emit('remove')"
        >
          <TrashIcon />
        </button>
      </div>
    </div>
  </li>
</template>

<style scoped>
/* A small card: name and remove button on top, fields below, pills under the fields. */
.ingredient-card {
  margin: 0 0 var(--space-2);
  border: 1px solid #e3d9ee;
  border-radius: 14px;
  background: #fff;
  list-style: none;
}
.ic-box {
  container-type: inline-size;
}
.ic-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 44px;
  grid-template-areas:
    "name remove"
    "fields fields"
    "pills pills";
  column-gap: var(--space-2);
  row-gap: 0;
  align-items: center;
  padding: 14px 12px 12px;
}
.ic-grid--compact {
  grid-template-areas: "name remove" "details details" "fields fields" "pills pills";
}
.ic-details-toggle {
  grid-area: details;
  justify-self: start;
  min-height: 44px;
  margin: 4px 0 0;
  max-width: 100%;
  text-align: start;
  overflow-wrap: anywhere;
}
.ic-name {
  grid-area: name;
  margin: 0;
  min-width: 0;
  color: var(--violet-dark);
  font-size: 0.9375rem;
  font-weight: 800;
  line-height: 1.25;
  hyphens: auto;
  overflow-wrap: break-word;
}
.ic-remove {
  grid-area: remove;
  display: grid;
  place-items: center;
  align-self: start;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 1px solid #dccdea;
  border-radius: 12px;
  background: #efe7f6;
  color: #6b5a7d;
}
.ic-fields {
  grid-area: fields;
  margin-top: 10px;
  display: grid;
  grid-template-columns: 2fr 3fr;
  gap: 12px;
}
.ic-field {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.ic-label {
  color: #5d5462;
  font-size: 0.8125rem;
  font-weight: 800;
}
.ic-field input {
  min-width: 0;
  min-height: 48px;
  margin: 0;
  border-radius: 12px;
}
.ic-unit input {
  padding-right: 36px;
}
.ic-chevron {
  position: absolute;
  right: 12px;
  bottom: 14px;
  color: var(--violet);
  pointer-events: none;
}
/* Pills fade and grow in (150-200 ms); hidden ones are neither focusable nor clickable. */
.ic-pills-wrap {
  grid-area: pills;
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  visibility: hidden;
  transition:
    grid-template-rows 180ms ease,
    opacity 180ms ease,
    visibility 0s linear 180ms;
}
.ic-pills-open {
  grid-template-rows: 1fr;
  opacity: 1;
  visibility: visible;
  transition:
    grid-template-rows 180ms ease,
    opacity 180ms ease,
    visibility 0s;
}
/* Another card opened its pills: this one closes at once, so only one list is ever shown. */
.ic-pills-instant {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .ic-pills-wrap,
  .ic-pills-open {
    transition: none;
  }
}
.ic-pills {
  min-height: 0;
  overflow: hidden;
  /* Room beside the pills, so the clipped box does not cut a focus ring. */
  margin-inline: -6px;
}
.ic-pills-in {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 6px 0;
}
.ic-pill {
  min-width: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0 16px;
  border: 0;
  border-radius: 999px;
  background: #efe7f6;
  color: var(--violet-dark);
  font-weight: 800;
}
.ic-pill[aria-pressed="true"] {
  background: var(--violet);
  color: #fff;
}
.ic-pill:hover:not([aria-pressed="true"]) {
  background: #e4d8ef;
  color: var(--violet-dark);
}
.ic-pill-active {
  outline: 3px solid var(--violet);
  outline-offset: -3px;
}
/* Large text on a narrow card (em of the card's own text): less side padding, the name keeps
   its size. A word that really does not fit breaks as an emergency brake. */
@container (max-width: 12em) {
  .ic-grid {
    column-gap: 4px;
    padding-inline: 12px;
  }
  /* Equal columns, so the label "Menge" stays whole. */
  .ic-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ic-label {
    font-size: 0.6875rem;
    white-space: nowrap;
  }
  .ic-name {
    hyphens: none;
    overflow-wrap: anywhere;
  }
}
</style>

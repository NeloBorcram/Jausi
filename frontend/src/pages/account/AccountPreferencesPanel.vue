<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../../account/useSession";
import { request, type ResponseData } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import type { components } from "../../api/schema";

type Preferences = ResponseData<"/account/preferences", "get">;
type Input = components["schemas"]["AccountPreferenceInput"];
type Diet = Input["diet"];

const props = defineProps<{ wizard?: boolean }>();
const emit = defineEmits<{
  dismiss: [];
  completed: [];
  saving: [active: boolean];
}>();
const { t } = useI18n();
const session = useSession();
const allowed = computed(
  () =>
    session.state.value === "signedIn" &&
    !!session.email.value &&
    (!props.wizard || validAccountId(session.accountId.value)) &&
    !writesBlocked.value,
);
const stored = ref<Preferences | null>(null);
const extended = computed(
  () => stored.value !== null && "cookingSkill" in stored.value,
);
const rangeSupported = computed(
  () =>
    stored.value !== null &&
    "preferredCookingMinutesMin" in stored.value &&
    "preferredCookingMinutesMax" in stored.value,
);
const timeRangeEnabled = ref(false);
const timeMinimum = ref(15);
const timeMaximum = ref(45);
const timeRangeSummary = computed(() => {
  if (!timeRangeEnabled.value) return t("profile.timeNoPreference");
  if (timeMinimum.value === timeMaximum.value)
    return t("profile.timeValue", { minutes: timeMinimum.value });
  return t("profile.timeRangeValue", {
    min: timeMinimum.value,
    max: timeMaximum.value,
  });
});
const open = ref(false);
const showMore = ref(false);
const busy = ref(false);
const message = ref<"saved" | "failed" | "">("");
const diet = ref<Diet>(null);
const householdSize = ref("");
const cookingSkill = ref<Exclude<Input["cookingSkill"], undefined>>(null);
const preferredEffort = ref<Exclude<Input["preferredEffort"], undefined>>(null);
const preferredCuisine =
  ref<Exclude<Input["preferredCuisine"], undefined>>(null);
const preferredBudget = ref<Exclude<Input["preferredBudget"], undefined>>(null);
const dislikedIngredients = ref<NonNullable<Input["dislikedIngredients"]>>([]);
const availableEquipment = ref<NonNullable<Input["availableEquipment"]>>([]);
const preferredCategories = ref<NonNullable<Input["preferredCategories"]>>([]);
const minutes = ref("");
const servings = ref("");
let generation = 0;

function resetFields(): void {
  diet.value = stored.value?.diet ?? null;
  minutes.value = String(stored.value?.preferredCookingMinutes ?? "");
  timeRangeEnabled.value = stored.value?.preferredCookingMinutes != null;
  timeMinimum.value =
    stored.value?.preferredCookingMinutesMin ??
    stored.value?.preferredCookingMinutes ??
    15;
  timeMaximum.value =
    stored.value?.preferredCookingMinutesMax ??
    stored.value?.preferredCookingMinutes ??
    45;
  servings.value = String(stored.value?.preferredServings ?? "");
  householdSize.value = String(stored.value?.householdSize ?? "");
  cookingSkill.value = stored.value?.cookingSkill ?? null;
  preferredEffort.value = stored.value?.preferredEffort ?? null;
  preferredCuisine.value = stored.value?.preferredCuisine ?? null;
  preferredBudget.value = stored.value?.preferredBudget ?? null;
  dislikedIngredients.value = [...(stored.value?.dislikedIngredients ?? [])];
  availableEquipment.value = [...(stored.value?.availableEquipment ?? [])];
  preferredCategories.value = [...(stored.value?.preferredCategories ?? [])];
}

function invalidate(): void {
  generation++;
  stored.value = null;
  open.value = false;
  showMore.value = false;
  busy.value = false;
  message.value = "";
  resetFields();
}

async function currentSession(
  address: string | null,
  actor: string | null,
): Promise<boolean> {
  const result = await request("get", "/session");
  return (
    result.ok &&
    result.data.email === address &&
    (!props.wizard ||
      (validAccountId(actor) && result.data.accountId === actor))
  );
}

function validNumber(value: unknown, maximum: number): boolean {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= maximum)
  );
}

function validRange(value: Preferences): boolean {
  const minimum = value.preferredCookingMinutesMin;
  const maximum = value.preferredCookingMinutesMax;
  if (minimum === undefined || maximum === undefined)
    return minimum === undefined && maximum === undefined;
  return (
    validNumber(minimum, 240) &&
    validNumber(maximum, 240) &&
    ((minimum === null &&
      maximum === null &&
      value.preferredCookingMinutes === null) ||
      (minimum !== null &&
        maximum !== null &&
        minimum <= maximum &&
        maximum === value.preferredCookingMinutes))
  );
}

function validCodes(value: unknown, allowed: string[]): boolean {
  return (
    value == null ||
    (Array.isArray(value) &&
      value.length <= allowed.length &&
      new Set(value).size === value.length &&
      value.every((code) => typeof code === "string" && allowed.includes(code)))
  );
}

function valid(value: Preferences): boolean {
  return (
    typeof value?.enabled === "boolean" &&
    [null, "FLEXIBLE", "VEGETARIAN", "VEGAN"].includes(value.diet) &&
    validNumber(value.preferredCookingMinutes, 240) &&
    validRange(value) &&
    validNumber(value.preferredServings, 12) &&
    (value.householdSize === undefined ||
      validNumber(value.householdSize, 20)) &&
    [undefined, null, "BEGINNER", "INTERMEDIATE", "EXPERIENCED"].includes(
      value.cookingSkill,
    ) &&
    [undefined, null, "SIMPLE", "STANDARD", "PROJECT"].includes(
      value.preferredEffort,
    ) &&
    [
      undefined,
      null,
      "AUSTRIAN",
      "MEDITERRANEAN",
      "ASIAN",
      "LATIN_AMERICAN",
      "MIDDLE_EASTERN",
      "OTHER",
    ].includes(value.preferredCuisine) &&
    [undefined, null, "ECONOMICAL", "BALANCED", "FLEXIBLE"].includes(
      value.preferredBudget,
    ) &&
    validCodes(value.dislikedIngredients, [
      "MUSHROOMS",
      "OLIVES",
      "ONION",
      "GARLIC",
      "CILANTRO",
      "CHILI",
    ]) &&
    validCodes(value.availableEquipment, [
      "OVEN",
      "STOVETOP",
      "MICROWAVE",
      "AIR_FRYER",
      "BLENDER",
      "PRESSURE_COOKER",
    ]) &&
    validCodes(value.preferredCategories, [
      "BREAKFAST",
      "LUNCH",
      "DINNER",
      "SNACK",
      "DESSERT",
      "MEAL_PREP",
    ])
  );
}

async function load(): Promise<void> {
  invalidate();
  if (!allowed.value) return;
  const run = generation;
  const address = session.email.value;
  const actor = session.accountId.value;
  const result = await request("get", "/account/preferences");
  if (run !== generation || !allowed.value || !result.ok) return;
  if (!valid(result.data) || !result.data.enabled) return;
  // Do not display data from a different session established in another tab.
  if (
    !(await currentSession(address, actor)) ||
    run !== generation ||
    !allowed.value
  )
    return;
  stored.value = result.data;
  resetFields();
}

watch(
  [
    session.state,
    session.email,
    session.accountId,
    sessionRevision,
    writesBlocked,
  ],
  () => void load(),
  {
    flush: "sync",
    immediate: true,
  },
);
onUnmounted(invalidate);

async function edit(): Promise<void> {
  if (!allowed.value || !stored.value?.enabled) return;
  resetFields();
  showMore.value = false;
  message.value = "";
  open.value = true;
  if (props.wizard) {
    await nextTick();
    document.getElementById("profile-diet")?.focus();
  }
}

function cancel(): void {
  if (busy.value) return;
  resetFields();
  message.value = "";
  open.value = false;
  if (props.wizard) emit("dismiss");
}

function optionalNumber(text: string): number | null {
  return text === "" ? null : Number(text);
}

function updateTimeBound(event: Event, bound: "minimum" | "maximum"): void {
  const input = event.target as HTMLInputElement;
  const value = Number(input.value);
  if (!Number.isInteger(value) || value < 1 || value > 240) return;
  if (bound === "minimum") {
    timeMinimum.value = Math.min(value, timeMaximum.value);
    input.value = String(timeMinimum.value);
  } else {
    timeMaximum.value = Math.max(value, timeMinimum.value);
    input.value = String(timeMaximum.value);
  }
}

/** Native form validation must be able to focus an invalid advanced field. */
function showInvalidPreference(event: Event): void {
  if (event.currentTarget instanceof HTMLDetailsElement)
    event.currentTarget.open = true;
}

async function save(clear = false): Promise<void> {
  if (!allowed.value || !stored.value?.enabled || busy.value) return;
  const body: Input = clear
    ? { diet: null, preferredCookingMinutes: null, preferredServings: null }
    : {
        diet: diet.value,
        preferredCookingMinutes: optionalNumber(minutes.value),
        preferredServings: optionalNumber(servings.value),
      };
  if (rangeSupported.value) {
    const hasRange = !clear && timeRangeEnabled.value;
    body.preferredCookingMinutes = hasRange ? timeMaximum.value : null;
    body.preferredCookingMinutesMin = hasRange ? timeMinimum.value : null;
    body.preferredCookingMinutesMax = hasRange ? timeMaximum.value : null;
    if (
      hasRange &&
      (!validNumber(timeMinimum.value, 240) ||
        !validNumber(timeMaximum.value, 240) ||
        timeMinimum.value > timeMaximum.value)
    ) {
      message.value = "failed";
      return;
    }
  }
  if (extended.value) {
    const optional: Partial<Input> = {
      householdSize: clear ? null : optionalNumber(householdSize.value),
      cookingSkill: clear ? null : cookingSkill.value,
      preferredEffort: clear ? null : preferredEffort.value,
      preferredCuisine: clear ? null : preferredCuisine.value,
      preferredBudget: clear ? null : preferredBudget.value,
      dislikedIngredients: clear ? null : dislikedIngredients.value,
      availableEquipment: clear ? null : availableEquipment.value,
      preferredCategories: clear ? null : preferredCategories.value,
    };
    if (!props.wizard) {
      Object.assign(body, optional);
    } else {
      // Only include changed optional fields. Collapsing the details does not discard
      // edits, while unseen fields retain the server's current values.
      for (const [field, value] of Object.entries(optional)) {
        const previous = stored.value[field as keyof Preferences];
        const changed = Array.isArray(value)
          ? JSON.stringify([...value].sort()) !==
            JSON.stringify(Array.isArray(previous) ? [...previous].sort() : [])
          : value !== (previous ?? null);
        if (changed) Object.assign(body, { [field]: value });
      }
    }
  }
  if (
    !validNumber(body.preferredCookingMinutes, 240) ||
    !validNumber(body.preferredServings, 12) ||
    (body.householdSize !== undefined && !validNumber(body.householdSize, 20))
  ) {
    if (props.wizard && body.householdSize !== undefined) showMore.value = true;
    message.value = "failed";
    return;
  }
  const run = generation;
  const address = session.email.value;
  const actor = session.accountId.value;
  busy.value = true;
  if (props.wizard) emit("saving", true);
  message.value = "";
  try {
    if (!(await currentSession(address, actor))) {
      if (run === generation) invalidate();
      return;
    }
    if (run !== generation || !allowed.value) return;
    const result = await request("put", "/account/preferences", { body });
    if (run !== generation || !allowed.value) return;
    if (!result.ok || !valid(result.data) || !result.data.enabled) {
      message.value = "failed";
      return;
    }
    if (!(await currentSession(address, actor))) {
      if (run === generation) invalidate();
      return;
    }
    if (run !== generation || !allowed.value) return;
    stored.value = result.data;
    resetFields();
    message.value = "saved";
    open.value = false;
    if (props.wizard) emit("completed");
  } finally {
    if (run === generation) busy.value = false;
    if (props.wizard) emit("saving", false);
  }
}
</script>

<template>
  <section
    v-if="stored?.enabled"
    class="profile-panel"
    aria-labelledby="profile-title"
  >
    <h2 id="profile-title">
      {{ wizard ? t("profile.wizardTitle") : t("profile.title") }}
    </h2>
    <div class="profile-card">
      <p>{{ wizard ? t("profile.wizardHint") : t("profile.hint") }}</p>
      <p v-if="message === 'saved'" role="status">{{ t("profile.saved") }}</p>
      <template v-if="!open">
        <div v-if="wizard" class="profile-actions">
          <button type="button" @click="edit">
            {{ t("profile.wizardStart") }}
          </button>
          <button type="button" class="btn-secondary" @click="cancel">
            {{ t("profile.wizardSkip") }}
          </button>
        </div>
        <button v-else type="button" @click="edit">
          {{ t("profile.edit") }}
        </button>
      </template>
      <form v-else @submit.prevent="save()">
        <fieldset :disabled="busy || !allowed">
          <legend>{{ t("profile.optional") }}</legend>
          <label for="profile-diet">{{ t("profile.diet") }}</label>
          <select id="profile-diet" v-model="diet">
            <option :value="null">{{ t("profile.unset") }}</option>
            <option value="FLEXIBLE">{{ t("profile.flexible") }}</option>
            <option value="VEGETARIAN">{{ t("profile.vegetarian") }}</option>
            <option value="VEGAN">{{ t("profile.vegan") }}</option>
          </select>
          <fieldset v-if="rangeSupported" class="profile-time-range">
            <legend>{{ t("profile.timeRange") }}</legend>
            <div class="profile-choice">
              <input
                id="profile-time-enabled"
                v-model="timeRangeEnabled"
                type="checkbox"
              />
              <label for="profile-time-enabled">{{
                t("profile.chooseTimeRange")
              }}</label>
            </div>
            <output class="profile-time-summary" aria-live="polite">
              {{ timeRangeSummary }}
            </output>
            <div class="profile-time-controls">
              <label for="profile-time-min">
                {{ t("profile.timeMinimum") }}
                <span>{{
                  t("profile.timeValue", { minutes: timeMinimum })
                }}</span>
              </label>
              <input
                id="profile-time-min"
                type="range"
                min="1"
                max="240"
                step="1"
                :value="timeMinimum"
                :disabled="!timeRangeEnabled"
                :aria-valuetext="
                  t('profile.timeValue', { minutes: timeMinimum })
                "
                @input="updateTimeBound($event, 'minimum')"
              />
              <label for="profile-time-max">
                {{ t("profile.timeMaximum") }}
                <span>{{
                  t("profile.timeValue", { minutes: timeMaximum })
                }}</span>
              </label>
              <input
                id="profile-time-max"
                type="range"
                min="1"
                max="240"
                step="1"
                :value="timeMaximum"
                :disabled="!timeRangeEnabled"
                :aria-valuetext="
                  t('profile.timeValue', { minutes: timeMaximum })
                "
                @input="updateTimeBound($event, 'maximum')"
              />
            </div>
          </fieldset>
          <template v-else>
            <label for="profile-minutes">{{ t("profile.minutes") }}</label>
            <input
              id="profile-minutes"
              v-model="minutes"
              type="number"
              min="1"
              max="240"
              step="1"
              inputmode="numeric"
            />
          </template>
          <label for="profile-servings">{{ t("profile.servings") }}</label>
          <input
            id="profile-servings"
            v-model="servings"
            type="number"
            min="1"
            max="12"
            step="1"
            inputmode="numeric"
          />
          <button
            v-if="wizard && extended"
            type="button"
            class="btn-secondary"
            :aria-expanded="showMore"
            @click="showMore = !showMore"
          >
            {{ showMore ? t("profile.wizardLess") : t("profile.wizardMore") }}
          </button>
          <component
            :is="wizard ? 'div' : 'details'"
            v-if="extended && (!wizard || showMore)"
            :class="wizard ? 'profile-extended' : 'profile-more'"
            @invalid.capture="showInvalidPreference"
          >
            <summary v-if="!wizard">{{ t("profile.morePreferences") }}</summary>
            <div class="profile-more-fields">
              <label for="profile-household">{{
                t("profile.householdSize")
              }}</label>
              <input
                id="profile-household"
                v-model="householdSize"
                type="number"
                min="1"
                max="20"
                step="1"
                inputmode="numeric"
              />
              <label for="profile-skill">{{ t("profile.skill") }}</label>
              <select id="profile-skill" v-model="cookingSkill">
                <option :value="null">{{ t("profile.unset") }}</option>
                <option value="BEGINNER">{{ t("profile.beginner") }}</option>
                <option value="INTERMEDIATE">
                  {{ t("profile.intermediate") }}
                </option>
                <option value="EXPERIENCED">
                  {{ t("profile.experienced") }}
                </option>
              </select>
              <label for="profile-effort">{{ t("profile.effort") }}</label>
              <select id="profile-effort" v-model="preferredEffort">
                <option :value="null">{{ t("profile.unset") }}</option>
                <option value="SIMPLE">{{ t("profile.simple") }}</option>
                <option value="STANDARD">{{ t("profile.standard") }}</option>
                <option value="PROJECT">{{ t("profile.project") }}</option>
              </select>
              <label for="profile-cuisine">{{ t("profile.cuisine") }}</label>
              <select id="profile-cuisine" v-model="preferredCuisine">
                <option :value="null">{{ t("profile.unset") }}</option>
                <option value="AUSTRIAN">{{ t("profile.austrian") }}</option>
                <option value="MEDITERRANEAN">
                  {{ t("profile.mediterranean") }}
                </option>
                <option value="ASIAN">{{ t("profile.asian") }}</option>
                <option value="LATIN_AMERICAN">
                  {{ t("profile.latinAmerican") }}
                </option>
                <option value="MIDDLE_EASTERN">
                  {{ t("profile.middleEastern") }}
                </option>
                <option value="OTHER">{{ t("profile.otherCuisine") }}</option>
              </select>
              <label for="profile-budget">{{ t("profile.budget") }}</label>
              <select id="profile-budget" v-model="preferredBudget">
                <option :value="null">{{ t("profile.unset") }}</option>
                <option value="ECONOMICAL">
                  {{ t("profile.economical") }}
                </option>
                <option value="BALANCED">{{ t("profile.balanced") }}</option>
                <option value="FLEXIBLE">
                  {{ t("profile.flexibleBudget") }}
                </option>
              </select>
              <fieldset class="profile-choices">
                <legend>{{ t("profile.dislikes") }}</legend>
                <div class="profile-choice">
                  <input
                    id="profile-dislikedIngredients-mushrooms"
                    v-model="dislikedIngredients"
                    type="checkbox"
                    value="MUSHROOMS"
                  />
                  <label for="profile-dislikedIngredients-mushrooms">{{
                    t("profile.mushrooms")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-dislikedIngredients-olives"
                    v-model="dislikedIngredients"
                    type="checkbox"
                    value="OLIVES"
                  />
                  <label for="profile-dislikedIngredients-olives">{{
                    t("profile.olives")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-dislikedIngredients-onion"
                    v-model="dislikedIngredients"
                    type="checkbox"
                    value="ONION"
                  />
                  <label for="profile-dislikedIngredients-onion">{{
                    t("profile.onion")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-dislikedIngredients-garlic"
                    v-model="dislikedIngredients"
                    type="checkbox"
                    value="GARLIC"
                  />
                  <label for="profile-dislikedIngredients-garlic">{{
                    t("profile.garlic")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-dislikedIngredients-cilantro"
                    v-model="dislikedIngredients"
                    type="checkbox"
                    value="CILANTRO"
                  />
                  <label for="profile-dislikedIngredients-cilantro">{{
                    t("profile.cilantro")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-dislikedIngredients-chili"
                    v-model="dislikedIngredients"
                    type="checkbox"
                    value="CHILI"
                  />
                  <label for="profile-dislikedIngredients-chili">{{
                    t("profile.chili")
                  }}</label>
                </div>
              </fieldset>
              <fieldset class="profile-choices">
                <legend>{{ t("profile.equipment") }}</legend>
                <div class="profile-choice">
                  <input
                    id="profile-availableEquipment-oven"
                    v-model="availableEquipment"
                    type="checkbox"
                    value="OVEN"
                  />
                  <label for="profile-availableEquipment-oven">{{
                    t("profile.oven")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-availableEquipment-stovetop"
                    v-model="availableEquipment"
                    type="checkbox"
                    value="STOVETOP"
                  />
                  <label for="profile-availableEquipment-stovetop">{{
                    t("profile.stovetop")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-availableEquipment-microwave"
                    v-model="availableEquipment"
                    type="checkbox"
                    value="MICROWAVE"
                  />
                  <label for="profile-availableEquipment-microwave">{{
                    t("profile.microwave")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-availableEquipment-air_fryer"
                    v-model="availableEquipment"
                    type="checkbox"
                    value="AIR_FRYER"
                  />
                  <label for="profile-availableEquipment-air_fryer">{{
                    t("profile.airFryer")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-availableEquipment-blender"
                    v-model="availableEquipment"
                    type="checkbox"
                    value="BLENDER"
                  />
                  <label for="profile-availableEquipment-blender">{{
                    t("profile.blender")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-availableEquipment-pressure_cooker"
                    v-model="availableEquipment"
                    type="checkbox"
                    value="PRESSURE_COOKER"
                  />
                  <label for="profile-availableEquipment-pressure_cooker">{{
                    t("profile.pressureCooker")
                  }}</label>
                </div>
              </fieldset>
              <fieldset class="profile-choices">
                <legend>{{ t("profile.categories") }}</legend>
                <div class="profile-choice">
                  <input
                    id="profile-preferredCategories-breakfast"
                    v-model="preferredCategories"
                    type="checkbox"
                    value="BREAKFAST"
                  />
                  <label for="profile-preferredCategories-breakfast">{{
                    t("profile.breakfast")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-preferredCategories-lunch"
                    v-model="preferredCategories"
                    type="checkbox"
                    value="LUNCH"
                  />
                  <label for="profile-preferredCategories-lunch">{{
                    t("profile.lunch")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-preferredCategories-dinner"
                    v-model="preferredCategories"
                    type="checkbox"
                    value="DINNER"
                  />
                  <label for="profile-preferredCategories-dinner">{{
                    t("profile.dinner")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-preferredCategories-snack"
                    v-model="preferredCategories"
                    type="checkbox"
                    value="SNACK"
                  />
                  <label for="profile-preferredCategories-snack">{{
                    t("profile.snack")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-preferredCategories-dessert"
                    v-model="preferredCategories"
                    type="checkbox"
                    value="DESSERT"
                  />
                  <label for="profile-preferredCategories-dessert">{{
                    t("profile.dessert")
                  }}</label>
                </div>
                <div class="profile-choice">
                  <input
                    id="profile-preferredCategories-meal_prep"
                    v-model="preferredCategories"
                    type="checkbox"
                    value="MEAL_PREP"
                  />
                  <label for="profile-preferredCategories-meal_prep">{{
                    t("profile.mealPrep")
                  }}</label>
                </div>
              </fieldset>
            </div>
          </component>
          <p>{{ t("profile.allergyNotice") }}</p>
          <p v-if="message === 'failed'" role="alert">
            {{ t("profile.failed") }}
          </p>
          <button type="submit">{{ t("profile.save") }}</button>
          <button v-if="!wizard" type="button" @click="save(true)">
            {{ t("profile.clear") }}
          </button>
          <button type="button" @click="cancel">
            {{ wizard ? t("profile.wizardSkip") : t("profile.cancel") }}
          </button>
        </fieldset>
      </form>
    </div>
  </section>
</template>

<style scoped>
.profile-extended {
  display: contents;
}
.profile-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.profile-actions button {
  flex: 1 1 130px;
  width: auto;
}

.profile-panel {
  margin: 22px 0 var(--space-4);
  min-width: 0;
}
.profile-panel h2 {
  margin: 0 4px 8px;
  color: var(--violet-dark);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.profile-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: var(--space-3);
}
.profile-card p {
  margin: 0;
  overflow-wrap: anywhere;
}
.profile-card fieldset {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  border: 0;
  min-width: 0;
  margin: 0;
  padding: 0;
}
.profile-card legend {
  margin-bottom: var(--space-2);
}
.profile-more {
  border-block: 1px solid var(--border);
}
.profile-more summary {
  box-sizing: border-box;
  min-height: 44px;
  padding: 12px 0;
  cursor: pointer;
  font-weight: 700;
}
.profile-more-fields {
  display: grid;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
}
.profile-card select,
.profile-card input,
.profile-card button {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  min-height: 44px;
  margin: 0;
  white-space: normal;
}
.profile-card button {
  hyphens: auto;
  overflow-wrap: anywhere;
}
.profile-card .profile-time-range {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: var(--space-2);
}
.profile-time-range legend {
  margin-bottom: 0;
  padding-inline: var(--space-1);
}
.profile-time-summary {
  font-weight: 700;
}
.profile-time-controls {
  display: grid;
  gap: var(--space-1);
}
.profile-time-controls label {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
}
.profile-card .profile-time-controls input[type="range"] {
  min-height: 44px;
  padding: 0;
  cursor: pointer;
}
.profile-card .profile-time-controls input:disabled {
  cursor: default;
}
.profile-choice {
  display: flex;
  align-items: center;
  min-height: 44px;
  gap: var(--space-2);
}
.profile-choice input {
  width: 24px;
  min-height: 24px;
  flex: 0 0 24px;
}
.profile-choice label {
  display: flex;
  align-items: center;
  min-height: 44px;
  flex: 1;
}
</style>

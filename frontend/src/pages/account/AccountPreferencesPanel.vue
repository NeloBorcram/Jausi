<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision, useSession } from "../../account/useSession";
import { request, type ResponseData } from "../../api/client";
import { writesBlocked } from "../../offline/offlineStatus";
import type { components } from "../../api/schema";

type Preferences = ResponseData<"/account/preferences", "get">;
type Input = components["schemas"]["AccountPreferenceInput"];
type Diet = Input["diet"];

const { t } = useI18n();
const session = useSession();
const allowed = computed(
  () =>
    session.state.value === "signedIn" &&
    !!session.email.value &&
    !writesBlocked.value,
);
const stored = ref<Preferences | null>(null);
const extended = computed(
  () => stored.value !== null && "cookingSkill" in stored.value,
);
const open = ref(false);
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
  busy.value = false;
  message.value = "";
  resetFields();
}

async function currentSession(address: string | null): Promise<boolean> {
  const result = await request("get", "/session");
  return result.ok && result.data.email === address;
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
  const result = await request("get", "/account/preferences");
  if (run !== generation || !allowed.value || !result.ok) return;
  if (!valid(result.data) || !result.data.enabled) return;
  // Do not display data from a different session established in another tab.
  if (!(await currentSession(address)) || run !== generation || !allowed.value)
    return;
  stored.value = result.data;
  resetFields();
}

watch(
  [session.state, session.email, sessionRevision, writesBlocked],
  () => void load(),
  {
    flush: "sync",
    immediate: true,
  },
);
onUnmounted(invalidate);

function edit(): void {
  if (!allowed.value || !stored.value?.enabled) return;
  resetFields();
  message.value = "";
  open.value = true;
}

function cancel(): void {
  if (busy.value) return;
  resetFields();
  message.value = "";
  open.value = false;
}

function optionalNumber(text: string): number | null {
  return text === "" ? null : Number(text);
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
  if (extended.value) {
    body.householdSize = clear ? null : optionalNumber(householdSize.value);
    body.cookingSkill = clear ? null : cookingSkill.value;
    body.preferredEffort = clear ? null : preferredEffort.value;
    body.preferredCuisine = clear ? null : preferredCuisine.value;
    body.preferredBudget = clear ? null : preferredBudget.value;
    body.dislikedIngredients = clear ? null : dislikedIngredients.value;
    body.availableEquipment = clear ? null : availableEquipment.value;
    body.preferredCategories = clear ? null : preferredCategories.value;
  }
  if (
    !validNumber(body.preferredCookingMinutes, 240) ||
    !validNumber(body.preferredServings, 12) ||
    (extended.value && !validNumber(body.householdSize, 20))
  ) {
    message.value = "failed";
    return;
  }
  const run = generation;
  const address = session.email.value;
  busy.value = true;
  message.value = "";
  try {
    if (!(await currentSession(address))) {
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
    if (!(await currentSession(address))) {
      if (run === generation) invalidate();
      return;
    }
    if (run !== generation || !allowed.value) return;
    stored.value = result.data;
    resetFields();
    message.value = "saved";
    open.value = false;
  } finally {
    if (run === generation) busy.value = false;
  }
}
</script>

<template>
  <section
    v-if="stored?.enabled"
    class="profile-panel"
    aria-labelledby="profile-title"
  >
    <h2 id="profile-title">{{ t("profile.title") }}</h2>
    <div class="profile-card">
      <p>{{ t("profile.hint") }}</p>
      <p v-if="message === 'saved'" role="status">{{ t("profile.saved") }}</p>
      <button v-if="!open" type="button" @click="edit">
        {{ t("profile.edit") }}
      </button>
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
          <details
            v-if="extended"
            class="profile-more"
            @invalid.capture="showInvalidPreference"
          >
            <summary>{{ t("profile.morePreferences") }}</summary>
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
          </details>
          <p>{{ t("profile.allergyNotice") }}</p>
          <p v-if="message === 'failed'" role="alert">
            {{ t("profile.failed") }}
          </p>
          <button type="submit">{{ t("profile.save") }}</button>
          <button type="button" @click="save(true)">
            {{ t("profile.clear") }}
          </button>
          <button type="button" @click="cancel">
            {{ t("profile.cancel") }}
          </button>
        </fieldset>
      </form>
    </div>
  </section>
</template>

<style scoped>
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

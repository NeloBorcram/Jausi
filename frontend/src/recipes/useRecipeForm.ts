import {
  computed,
  getCurrentInstance,
  onUnmounted,
  ref,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";
import {
  confirmAccount,
  expireKeepingPage,
  useSession,
} from "../account/useSession";
import {
  holdOnUnauthenticated,
  isOffline,
  request,
  type FieldError,
} from "../api/client";
import { isUnreachable } from "../offline/offlineCache";
import { storeRecipeInCopy } from "../offline/offlinePreload";
import { fieldErrorText } from "../i18n";
import type { Ingredient } from "../components/useIngredientSuggestions";
import { toFailure, type Failure } from "./failure";
import type { Recipe, RecipeInput } from "./types";

/** Limits of the recipe form; the server enforces the same ones (api/openapi.yaml, RecipeInput). */
export const MAX_INGREDIENTS = 50;
export const MAX_NAME_LENGTH = 100;
export const MAX_INSTRUCTIONS_LENGTH = 10_000;
export const MAX_QUANTITY_LENGTH = 50;

export type FormLine = {
  ingredientId: number;
  name: string;
  /** Free text, may be empty. */
  quantity: string;
};

/**
 * Why the last save did not reach the recipes: the session expired ("signedOut"), or since
 * then another account signed in on this device ("otherAccount").
 */
export type SessionProblem = "signedOut" | "otherAccount";

export type RecipeForm = {
  name: Ref<string>;
  instructions: Ref<string>;
  /** Optional number of portions; "" while the field is empty. */
  servings: Ref<number | "">;
  /** Optional preparation time in minutes; "" while the field is empty. */
  minutes: Ref<number | "">;
  lines: Ref<FormLine[]>;
  /** true after the same ingredient was added again (US-04 AK 4). */
  duplicateHint: Ref<boolean>;
  /** Name of the ingredient that was added twice, for the hint text. */
  duplicateName: Ref<string>;
  /** true after adding an ingredient was refused because the recipe has MAX_INGREDIENTS already. */
  limitHint: Ref<boolean>;
  /** Field errors of the last failed save, as sent by the API. */
  fieldErrors: Ref<FieldError[]>;
  failure: Ref<Failure | null>;
  /** Set when the last save found no session or another account; the input stays. */
  sessionProblem: Ref<SessionProblem | null>;
  saving: Ref<boolean>;
  /** Edit mode: fills the form from GET /recipes/{id}. */
  load: () => Promise<void>;
  addIngredient: (ingredient: Ingredient) => void;
  removeIngredient: (ingredientId: number) => void;
  setQuantity: (ingredientId: number, quantity: string) => void;
  /** Translated error text for one field, or undefined. */
  errorFor: (field: string) => string | undefined;
  /** POST (create) or PUT (edit); the saved recipe, or null when not saved. */
  save: () => Promise<Recipe | null>;
  /** true while the form differs from its last loaded or saved state. */
  dirty: ComputedRef<boolean>;
  /** Field to focus after a failed save: first of name, servings, time, ingredients, instructions with an error. */
  firstErrorField: ComputedRef<string | undefined>;
};

/** Optional new-recipe input, either from a public starter or an explicitly reviewed copy. */
export type RecipeDraft = {
  name: string;
  instructions: string;
  servings: number | null;
  minutes: number | null;
  ingredients: FormLine[];
};

/** US-04 create and US-06 edit. Without an id the form creates. */
export function useRecipeForm(id?: number, draft?: RecipeDraft): RecipeForm {
  const name = ref(id === undefined ? (draft?.name ?? "") : "");
  const instructions = ref(id === undefined ? (draft?.instructions ?? "") : "");
  const servings = ref<number | "">(
    id === undefined ? (draft?.servings ?? "") : "",
  );
  const minutes = ref<number | "">(
    id === undefined ? (draft?.minutes ?? "") : "",
  );
  const lines = ref<FormLine[]>(
    id === undefined
      ? (draft?.ingredients.map((line) => ({ ...line })) ?? [])
      : [],
  );
  const duplicateHint = ref(false);
  const duplicateName = ref("");
  const limitHint = ref(false);
  const fieldErrors = ref<FieldError[]>([]);
  const failure = ref<Failure | null>(null);
  const sessionProblem = ref<SessionProblem | null>(null);
  const saving = ref(false);
  /**
   * After a 401 that kept this page: remembers the account the input belongs to, so it is
   * never saved into another one.
   */
  let expired: { owner: string | null } | null = null;
  /** The account the input belongs to; fixed once the server confirmed one. */
  let formOwner: string | null = null;
  let formOwnerId: string | null = null;
  const { state, email, accountId } = useSession();
  const stopOwnerWatch = watch(
    [state, email, accountId],
    () => {
      if (state.value !== "signedIn" || email.value === null) return;
      if (formOwner === null) {
        formOwner = email.value;
        formOwnerId = accountId.value;
      }
    },
    { immediate: true, flush: "sync" },
  );
  const mounted = getCurrentInstance() !== null;
  /** Keeps this page on a 401; held while there is unsaved input or a save runs. */
  let release: (() => void) | null = null;
  function hold(): void {
    release ??= holdOnUnauthenticated(sessionLost);
  }
  function letGo(): void {
    release?.();
    release = null;
  }
  if (mounted) onUnmounted(letGo);
  // Outside a component the watcher would live on.
  else stopOwnerWatch();

  function sessionLost(): void {
    const known = useSession().email.value;
    // Also again after a return to the same account (the account is known then).
    if (!expired || known !== null) {
      expired = { owner: expired?.owner ?? known };
      expireKeepingPage();
    }
    sessionProblem.value = "signedOut";
  }

  function snapshot(): string {
    return JSON.stringify([
      name.value,
      instructions.value,
      servings.value,
      minutes.value,
      lines.value.map((line) => [line.ingredientId, line.quantity]),
    ]);
  }
  // State the form is compared with: empty, then the loaded or last saved recipe.
  const baseline = ref(snapshot());

  function clearErrors(field: string): void {
    if (fieldErrors.value.some((error) => error.field === field)) {
      fieldErrors.value = fieldErrors.value.filter(
        (error) => error.field !== field,
      );
    }
  }
  // An error is outdated as soon as its field is edited.
  watch(name, () => clearErrors("name"));
  watch(instructions, () => clearErrors("instructions"));
  watch(servings, () => clearErrors("servings"));
  watch(minutes, () => clearErrors("preparationMinutes"));

  async function load(): Promise<void> {
    if (id === undefined) return;
    const result = await request("get", "/recipes/{id}", { params: { id } });
    if (!result.ok) {
      // A proxy error counts as no connection too: the recheck then reloads the page.
      if (isUnreachable(result)) isOffline.value = true;
      failure.value = toFailure(result);
      return;
    }
    failure.value = null;
    name.value = result.data.name;
    instructions.value = result.data.instructions;
    servings.value = result.data.servings ?? "";
    minutes.value = result.data.preparationMinutes ?? "";
    lines.value = result.data.ingredients.map((line) => ({
      ingredientId: line.ingredientId,
      name: line.name,
      quantity: line.quantity ?? "",
    }));
    baseline.value = snapshot();
  }

  function addIngredient(ingredient: Ingredient): void {
    if (lines.value.some((line) => line.ingredientId === ingredient.id)) {
      duplicateHint.value = true;
      duplicateName.value = ingredient.name;
      return;
    }
    duplicateHint.value = false;
    if (lines.value.length >= MAX_INGREDIENTS) {
      limitHint.value = true;
      return;
    }
    limitHint.value = false;
    clearErrors("ingredients");
    lines.value.push({
      ingredientId: ingredient.id,
      name: ingredient.name,
      quantity: "",
    });
  }

  function removeIngredient(ingredientId: number): void {
    limitHint.value = false;
    clearErrors("ingredients");
    lines.value = lines.value.filter(
      (line) => line.ingredientId !== ingredientId,
    );
  }

  function setQuantity(ingredientId: number, quantity: string): void {
    const line = lines.value.find((l) => l.ingredientId === ingredientId);
    if (line) line.quantity = quantity;
  }

  function errorFor(field: string): string | undefined {
    const error = fieldErrors.value.find((e) => e.field === field);
    return error ? fieldErrorText(error) : undefined;
  }

  function body(): RecipeInput {
    // PUT replaces the whole recipe: values that are set are sent back, empty ones are left out.
    return {
      ...(servings.value === "" ? {} : { servings: servings.value }),
      ...(minutes.value === "" ? {} : { preparationMinutes: minutes.value }),
      name: name.value,
      ingredients: lines.value.map((line) =>
        line.quantity.trim() === ""
          ? { ingredientId: line.ingredientId }
          : { ingredientId: line.ingredientId, quantity: line.quantity },
      ),
      instructions: instructions.value,
    };
  }

  /**
   * Asks the server which account this tab is signed in with now, before anything is
   * written: another one may have signed in unnoticed. Returns false when the input must
   * not be saved.
   */
  function belongsToOwner(
    owner: string | null,
    actual: { email: string; accountId?: string },
  ): boolean {
    // Once known, only the stable identifier can prove ownership. Missing proof fails closed.
    return formOwnerId !== null
      ? actual.accountId === formOwnerId
      : owner === null || actual.email === owner;
  }

  async function sameAccountAgain(owner: string | null): Promise<boolean> {
    // A 401 below marks the session as expired, so look before asking.
    const wasExpired = expired !== null;
    const result = await request("get", "/session");
    if (!result.ok) {
      // The app started without a connection, so no account was ever confirmed: the save
      // itself then reports the missing connection.
      if (formOwner === null && !expired && isUnreachable(result)) return true;
      if (result.kind === "error" && result.status === 401) {
        sessionLost();
        // First notice of the expiry: without a session the save writes nothing either,
        // and its 401 is the answer to the save.
        if (!wasExpired) return true;
      } else if (isUnreachable(result)) {
        isOffline.value = true;
        failure.value = { kind: "offline" };
      } else {
        failure.value = toFailure(result);
      }
      return false;
    }
    confirmAccount(
      result.data.email,
      result.data.avatar,
      result.data.accountId,
    );
    // An unknown owner cannot be compared; the server still writes only into its session's account.
    if (!belongsToOwner(owner, result.data)) {
      sessionProblem.value = "otherAccount";
      return false;
    }
    return true;
  }

  async function save(): Promise<Recipe | null> {
    saving.value = true;
    fieldErrors.value = [];
    failure.value = null;
    sessionProblem.value = null;
    // A 401 of this save must not leave the page.
    hold();
    // Without any known account (session still unanswered) there is nothing to compare.
    const owner = formOwner ?? expired?.owner ?? email.value;
    if ((expired || owner !== null) && !(await sameAccountAgain(owner))) {
      saving.value = false;
      return null;
    }
    const result =
      id === undefined
        ? await request("post", "/recipes", { body: body() })
        : await request("put", "/recipes/{id}", {
            params: { id },
            body: body(),
          });
    saving.value = false;
    if (!result.ok && result.kind === "error" && result.status === 401) {
      sessionLost();
      return null;
    }
    expired = null;
    if (result.ok) baseline.value = snapshot();
    // Unsaved input of a mounted form stays protected.
    if (!mounted || !dirty.value) letGo();
    if (result.ok) {
      // Readable offline without reopening the archive (#171).
      storeRecipeInCopy(result.data);
      return result.data;
    }
    if (result.kind === "error" && result.error.fields.length > 0) {
      fieldErrors.value = result.error.fields;
      return null;
    }
    failure.value = toFailure(result);
    return null;
  }

  /** Only the answer to the latest check counts. */
  let latestCheck = 0;
  /** Back on this tab: while a session message shows, ask again who is signed in. */
  async function checkReturn(): Promise<void> {
    const owner = formOwner ?? expired?.owner ?? null;
    if (owner === null || !sessionProblem.value || saving.value) return;
    const check = ++latestCheck;
    const result = await request("get", "/session");
    if (check !== latestCheck || saving.value || !result.ok) return;
    confirmAccount(
      result.data.email,
      result.data.avatar,
      result.data.accountId,
    );
    sessionProblem.value = belongsToOwner(owner, result.data)
      ? null
      : "otherAccount";
  }
  function checkVisible(): void {
    if (document.visibilityState === "visible") void checkReturn();
  }
  if (mounted) {
    window.addEventListener("focus", checkReturn);
    document.addEventListener("visibilitychange", checkVisible);
    onUnmounted(() => {
      window.removeEventListener("focus", checkReturn);
      document.removeEventListener("visibilitychange", checkVisible);
    });
  }

  const dirty = computed(() => snapshot() !== baseline.value);
  // The session can also end without a save, e.g. found out by a reconnect.
  if (mounted) {
    watch(dirty, (unsaved) => {
      if (unsaved) hold();
      else if (!expired && !saving.value) letGo();
    });
  }

  /** Fields in page order; the first one with an error gets the focus. */
  const FIELD_ORDER = [
    "name",
    "servings",
    "preparationMinutes",
    "ingredients",
    "instructions",
  ];
  const firstErrorField = computed(() =>
    FIELD_ORDER.find((field) =>
      fieldErrors.value.some((error) => error.field === field),
    ),
  );

  return {
    dirty,
    firstErrorField,
    name,
    instructions,
    servings,
    minutes,
    lines,
    duplicateHint,
    duplicateName,
    limitHint,
    fieldErrors,
    failure,
    sessionProblem,
    saving,
    load,
    addIngredient,
    removeIngredient,
    setQuantity,
    errorFor,
    save,
  };
}

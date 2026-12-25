import { onUnmounted, ref, watch, type ComputedRef, type Ref } from "vue";
import {
  confirmAccount,
  expireKeepingPage,
  useSession,
} from "../account/useSession";
import { holdOnUnauthenticated, request, type FieldError } from "../api/client";
import { isUnreachable } from "../offline/offlineCache";
import { storeRecipeInCopy } from "../offline/offlinePreload";
import { toFailure, type Failure } from "./failure";
import type { Recipe, RecipeInput } from "./types";

/** Result of saving one section of the recipe page. */
export type SaveResult =
  | { kind: "saved"; recipe: Recipe }
  | { kind: "fields"; errors: FieldError[] }
  | { kind: "failed"; failure: Failure }
  | { kind: "signedOut" }
  | { kind: "otherAccount" };

export type SectionSave = {
  /** Saves the changed fields; everything else is sent as last saved (PUT replaces the recipe). */
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
  saving: Ref<boolean>;
  /** The session ended while input was unsaved; the input stays. */
  signedOut: Ref<boolean>;
  /** Another account is signed in now; nothing was saved. */
  otherAccount: Ref<boolean>;
};

/** The saved recipe as the API's input; empty quantities are left out. */
export function toInput(recipe: Recipe): RecipeInput {
  return {
    name: recipe.name,
    ingredients: recipe.ingredients.map((line) =>
      line.quantity
        ? { ingredientId: line.ingredientId, quantity: line.quantity }
        : { ingredientId: line.ingredientId },
    ),
    instructions: recipe.instructions,
    servings: recipe.servings,
    preparationMinutes: recipe.preparationMinutes,
  };
}

/**
 * Saves single sections of the recipe page (#241): each section sends its own change on top
 * of the last saved recipe. While input is unsaved or a save runs, a 401 does not leave the page.
 */
export function useSectionSave(
  id: number,
  recipe: Ref<Recipe | null>,
  dirty: ComputedRef<boolean>,
): SectionSave {
  const saving = ref(false);
  const signedOut = ref(false);
  /** Owner of the page: another account signed in on this device since. */
  const otherAccount = ref(false);
  const { email, accountId } = useSession();
  let owner: string | null = null;
  let ownerId: string | null = null;
  const stopOwnerWatch = watch(
    [email, accountId],
    () => {
      if (owner === null && email.value !== null) {
        owner = email.value;
        ownerId = accountId.value;
      }
    },
    { immediate: true, flush: "sync" },
  );
  let release: (() => void) | null = null;

  function sync(): void {
    const needed = dirty.value || saving.value;
    if (needed && !release) {
      release = holdOnUnauthenticated(() => {
        expireKeepingPage();
        signedOut.value = true;
      });
    } else if (!needed && release) {
      release();
      release = null;
    }
  }
  watch([dirty, saving], sync, { immediate: true });
  onUnmounted(() => {
    stopOwnerWatch();
    release?.();
    release = null;
  });

  async function save(change: Partial<RecipeInput>): Promise<SaveResult> {
    if (!recipe.value) return { kind: "failed", failure: { kind: "offline" } };
    saving.value = true;
    sync();
    // Another account may have signed in unnoticed: ask before anything is written.
    otherAccount.value = false;
    if (owner !== null) {
      const who = await request("get", "/session");
      if (!who.ok) {
        saving.value = false;
        if (who.kind === "error" && who.status === 401) {
          signedOut.value = true;
          return { kind: "signedOut" };
        }
        return {
          kind: "failed",
          failure: isUnreachable(who) ? { kind: "offline" } : toFailure(who),
        };
      }
      confirmAccount(who.data.email, who.data.avatar, who.data.accountId);
      if (
        ownerId !== null
          ? who.data.accountId !== ownerId
          : who.data.email !== owner
      ) {
        saving.value = false;
        otherAccount.value = true;
        return { kind: "otherAccount" };
      }
    }
    const result = await request("put", "/recipes/{id}", {
      params: { id },
      body: { ...toInput(recipe.value), ...change },
    });
    saving.value = false;
    if (result.ok) {
      signedOut.value = false;
      recipe.value = result.data;
      // Readable offline without reopening the archive (#171).
      storeRecipeInCopy(result.data);
      return { kind: "saved", recipe: result.data };
    }
    if (result.kind === "error" && result.status === 401) {
      signedOut.value = true;
      return { kind: "signedOut" };
    }
    if (result.kind === "error" && result.error.fields.length > 0) {
      return { kind: "fields", errors: result.error.fields };
    }
    return { kind: "failed", failure: toFailure(result) };
  }

  return { save, saving, signedOut, otherAccount };
}

import { useSession, validAccountId } from "../account/useSession";
import { captureSessionScope } from "../account/sessionScope";
import { request } from "../api/client";
import { writesBlocked } from "../offline/offlineStatus";
import type { components } from "../api/schema";
import type { RecipeInput } from "./types";
import type { starterRecipe } from "./starterCatalog";

export type StarterCopyMode =
  components["schemas"]["StarterCopyPreference"]["mode"];

export function isCopyMode(value: unknown): value is StarterCopyMode {
  return value === "ASK" || value === "ALWAYS" || value === "NEVER";
}

/** Never persist an ephemeral meal projection or write any account identifier. */
export function starterCopyInput(
  source: NonNullable<ReturnType<typeof starterRecipe>>,
): RecipeInput {
  return {
    name: source.name,
    instructions: source.instructions,
    servings: source.servings,
    preparationMinutes: source.minutes,
    ingredients: source.ingredients.map(({ ingredientId, quantity }) => ({
      ingredientId,
      quantity,
    })),
  };
}

/** A different tab can have signed into another account unnoticed. Recheck the
 * actual session before optional writes and before displaying private copies. */
export function starterCopyScope() {
  const session = useSession();
  const currentScope = captureSessionScope();
  const email = session.email.value;
  const accountId = session.accountId.value;
  const current = () =>
    currentScope() &&
    session.state.value === "signedIn" &&
    !!email &&
    !writesBlocked.value;
  async function verify(): Promise<boolean> {
    if (!current()) return false;
    const result = await request("get", "/session");
    return (
      current() &&
      result.ok &&
      (validAccountId(accountId)
        ? result.data.accountId === accountId
        : result.data.email === email)
    );
  }
  return { current, verify };
}

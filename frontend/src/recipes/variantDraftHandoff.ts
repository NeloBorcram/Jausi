import { watch } from "vue";
import { captureSessionScope } from "../account/sessionScope";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../account/useSession";
import { writesBlocked } from "../offline/offlineStatus";
import type { RecipeDraft } from "./useRecipeForm";

let pending: RecipeDraft | undefined;
let current: (() => boolean) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let stopWatch: (() => void) | undefined;

export function discardVariantDraft(): void {
  pending = undefined;
  current = undefined;
  clearTimeout(timer);
  timer = undefined;
  stopWatch?.();
  stopWatch = undefined;
}

/** One-time in-memory handoff; never serialized to a URL, browser history or local storage. */
export function stageVariantDraft(draft: RecipeDraft): boolean {
  discardVariantDraft();
  const session = useSession();
  if (
    session.state.value !== "signedIn" ||
    !validAccountId(session.accountId.value) ||
    writesBlocked.value
  )
    return false;
  pending = {
    ...draft,
    ingredients: draft.ingredients.map((row) => ({ ...row })),
  };
  current = captureSessionScope();
  timer = setTimeout(discardVariantDraft, 120_000);
  stopWatch = watch(
    [sessionRevision, session.accountId, session.state, writesBlocked],
    discardVariantDraft,
    { flush: "sync" },
  );
  return true;
}

/** The static marker selects the intentional copy flow; no draft can survive a reload. */
export function consumeVariantDraft(marker: unknown): RecipeDraft | undefined {
  const result =
    marker === "copy" && current?.() && !writesBlocked.value
      ? pending
      : undefined;
  discardVariantDraft();
  return result;
}

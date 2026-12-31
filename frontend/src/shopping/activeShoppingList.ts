import { readonly, ref, watch } from "vue";
import {
  sessionRevision,
  useSession,
  validAccountId,
} from "../account/useSession";

const session = useSession();
let preferred: number | undefined;
let transfer: symbol | null = null;
const transferring = ref(false);

/** Only in-memory routing hints. Never authorize a write from a cached id. */
watch(
  [sessionRevision, session.accountId, session.state],
  () => {
    preferred = undefined;
    transfer = null;
    transferring.value = false;
  },
  { flush: "sync" },
);

export const shoppingTransferBusy = readonly(transferring);

function currentAccount(): boolean {
  return (
    session.state.value === "signedIn" &&
    validAccountId(session.accountId.value)
  );
}

export function rememberShoppingList(id: number): void {
  if (currentAccount() && Number.isSafeInteger(id) && id > 0) preferred = id;
}

/** Previously confirmed routing hint only. The caller must still check both live responses. */
export function rememberedShoppingList(): number | undefined {
  return currentAccount() ? preferred : undefined;
}

/** The server must have just returned these accessible lists. */
export function preferredShoppingList(
  lists: readonly { id: number; archived?: boolean }[],
): number | undefined {
  const active = lists.filter((entry) => !entry.archived);
  return (
    (currentAccount() && active.some(({ id }) => id === preferred)
      ? preferred
      : undefined) ?? active[0]?.id
  );
}

/** New names derive from existing list names, not from a fragile device counter. */
export function defaultShoppingListName(
  base: string,
  lists: readonly { name: string }[],
): string {
  let highest = 0;
  const prefix = base + " ";
  const names = new Set(lists.map(({ name }) => name));
  for (const name of names) {
    if (!name.startsWith(prefix)) continue;
    const suffix = name.slice(prefix.length);
    if (!/^[1-9]\d*$/.test(suffix)) continue;
    const number = Number(suffix);
    if (Number.isSafeInteger(number) && number < Number.MAX_SAFE_INTEGER)
      highest = Math.max(highest, number);
  }
  let next = highest + 1;
  if (names.has(prefix + next)) {
    next = 1;
    while (names.has(prefix + next)) next++;
  }
  return prefix + next;
}

/** Serialize recipe-to-list transfers and initial creation across component instances.
 * A previous session's finally block cannot release a new session's operation. */
export function startShoppingTransfer(): (() => void) | null {
  if (!currentAccount() || transfer !== null) return null;
  const lease = Symbol();
  transfer = lease;
  transferring.value = true;
  return () => {
    if (transfer !== lease) return;
    transfer = null;
    transferring.value = false;
  };
}

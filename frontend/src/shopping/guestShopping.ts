import { computed, onScopeDispose, ref, watch } from "vue";
import type { components } from "../api/schema";
import { shoppingCategories } from "./types";

export type GuestList = components["schemas"]["ShoppingGuestList"];
export type GuestItem = components["schemas"]["ShoppingGuestItem"];
type GuestFailure = "unavailable" | "network" | "conflict";
type GuestResult =
  { ok: true; data: GuestList } | { ok: false; kind: GuestFailure };

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export function guestTokenFromHash(hash: string): string | null {
  return hash.startsWith("#") && TOKEN.test(hash.slice(1))
    ? hash.slice(1)
    : null;
}

export function guestLinkUrl(origin: string, token: string): string {
  if (!TOKEN.test(token)) throw new Error("Invalid guest token");
  return new URL("/shared-shopping#" + token, origin).href;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === "number" && Number.isFinite(value) && value > 0)
  );
}

/** Strict projection: never accept a response with account, stock or recipe metadata. */
function parseGuestList(raw: unknown): GuestList | null {
  if (
    !record(raw) ||
    Object.keys(raw).length !== 2 ||
    typeof raw.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(raw.expiresAt)) ||
    !Array.isArray(raw.items) ||
    raw.items.length > 250
  )
    return null;
  const ids = new Set<number>();
  for (const row of raw.items) {
    if (
      !record(row) ||
      Object.keys(row).length !== (row.received === undefined ? 9 : 10) ||
      (row.received !== undefined && typeof row.received !== "boolean") ||
      typeof row.id !== "number" ||
      !Number.isSafeInteger(row.id) ||
      row.id <= 0 ||
      ids.has(row.id) ||
      typeof row.name !== "string" ||
      !row.name ||
      !shoppingCategories.some((category) => category === row.category) ||
      (row.quantityText !== null && typeof row.quantityText !== "string") ||
      ![null, "G", "ML", "COUNT"].includes(row.unit as string | null) ||
      !numberOrNull(row.packSize) ||
      !numberOrNull(row.missingAmount) ||
      !numberOrNull(row.packages) ||
      typeof row.checked !== "boolean"
    )
      return null;
    ids.add(row.id);
  }
  return raw as GuestList;
}

async function send(
  token: string,
  language: string,
  itemId?: number,
  checked?: boolean,
): Promise<GuestResult> {
  if (
    !TOKEN.test(token) ||
    (itemId !== undefined && (!Number.isSafeInteger(itemId) || itemId <= 0))
  )
    return { ok: false, kind: "unavailable" };
  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Jausi-Guest-Token": token,
      "Accept-Language": language,
    };
    const write = itemId !== undefined;
    if (write) headers["Content-Type"] = "application/json";
    const response = await fetch(
      write ? "/api/shared-shopping/items/" + itemId : "/api/shared-shopping",
      {
        method: write ? "PATCH" : "GET",
        headers,
        ...(write ? { body: JSON.stringify({ checked }) } : {}),
        // Hosted staging's separate ingress still requires HTTP Basic credentials.
        // The guest API never uses account session cookies; everywhere else omit them.
        credentials:
          globalThis.location?.origin === "https://app-staging.jausi.at"
            ? "same-origin"
            : "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
      },
    );
    if ([401, 403, 404].includes(response.status))
      return { ok: false, kind: "unavailable" };
    if (response.status === 409) return { ok: false, kind: "conflict" };
    if (!response.ok) return { ok: false, kind: "network" };
    const data = parseGuestList(await response.json());
    if (!data) return { ok: false, kind: "network" };
    return { ok: true, data };
  } catch {
    return { ok: false, kind: "network" };
  }
}

export const requestGuestList = (token: string, language: string) =>
  send(token, language);
export const setGuestChecked = (
  token: string,
  language: string,
  itemId: number,
  checked: boolean,
) => send(token, language, itemId, checked);

/** Public-link state is memory-only; a route change, revocation or failure clears all data. */
export function useGuestShopping(hash: () => string, language: () => string) {
  const list = ref<GuestList | null>(null);
  const failure = ref<GuestFailure | null>(null);
  const busy = ref(false);
  let generation = 0;
  let disposed = false;
  function clear(): void {
    generation++;
    busy.value = false;
    list.value = null;
    failure.value = null;
  }
  watch(hash, clear, { flush: "sync" });
  onScopeDispose(() => {
    disposed = true;
    clear();
  });

  async function run(itemId?: number, checked?: boolean): Promise<void> {
    if (disposed || busy.value) return;
    const token = guestTokenFromHash(hash());
    if (!token) {
      clear();
      failure.value = "unavailable";
      return;
    }
    const current = generation;
    busy.value = true;
    const result = await send(token, language(), itemId, checked);
    if (disposed || generation !== current) return;
    busy.value = false;
    if (result.ok) {
      list.value = result.data;
      failure.value = null;
    } else {
      list.value = null;
      failure.value = result.kind;
    }
  }

  return {
    list,
    failure,
    busy,
    clear,
    remaining: computed(
      () => list.value?.items.filter((row) => !row.checked) ?? [],
    ),
    checked: computed(
      () => list.value?.items.filter((row) => row.checked) ?? [],
    ),
    load: () => run(),
    check: (id: number, checked: boolean) =>
      list.value?.items.some((row) => row.id === id)
        ? run(id, checked)
        : Promise.resolve(),
  };
}

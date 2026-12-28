const CODE = /^[A-Za-z0-9_-]{43}$/;
const PENDING = "jausi.shopping.pending-invitation";
const AUTH_WINDOW = 30 * 60 * 1000;

export function invitationCode(hash: string): string | null {
  return hash.startsWith("#") && CODE.test(hash.slice(1))
    ? hash.slice(1)
    : null;
}

export function invitationLink(origin: string, code: string): string {
  if (!CODE.test(code)) throw new Error("Invalid invitation");
  return new URL("/join-shopping#" + code, origin).href;
}

/** Only store an explicitly chosen pending invitation for the auth round trip, in this tab. */
export function rememberPendingInvitation(
  code: string,
  kind: "shopping" | "household" = "shopping",
): boolean {
  if (!CODE.test(code)) return false;
  try {
    sessionStorage.setItem(
      kind === "household" ? PENDING + ".household" : PENDING,
      JSON.stringify({ code, until: Date.now() + AUTH_WINDOW }),
    );
    return true;
  } catch {
    return false;
  }
}

export function takePendingInvitation(
  kind: "shopping" | "household" = "shopping",
): string | null {
  try {
    const key = kind === "household" ? PENDING + ".household" : PENDING;
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw) return null;
    const pending = JSON.parse(raw);
    return typeof pending.code === "string" &&
      CODE.test(pending.code) &&
      typeof pending.until === "number" &&
      pending.until > Date.now() &&
      pending.until <= Date.now() + AUTH_WINDOW
      ? pending.code
      : null;
  } catch {
    return null;
  }
}

export type InvitationPreview = {
  listName: string;
  inviterName: string | null;
};

export async function previewInvitation(
  code: string,
): Promise<InvitationPreview | null> {
  if (!CODE.test(code)) return null;
  try {
    const response = await fetch("/api/shopping-invitations/preview", {
      headers: { Accept: "application/json", "X-Jausi-Invitation-Code": code },
      credentials:
        globalThis.location?.origin === "https://app-staging.jausi.at"
          ? "same-origin"
          : "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      Object.keys(data).length !== 2 ||
      !("listName" in data) ||
      typeof data.listName !== "string" ||
      !data.listName ||
      !("inviterName" in data) ||
      (data.inviterName !== null && typeof data.inviterName !== "string")
    )
      return null;
    return { listName: data.listName, inviterName: data.inviterName };
  } catch {
    return null;
  }
}

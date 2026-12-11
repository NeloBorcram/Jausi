import type { Router } from "vue-router";
import { setNotice } from "../notice";
import { clearSession, useSession } from "./useSession";

/** Set after a sign-out, so the login page puts the focus on its email field. */
let focusLoginEmail = false;

/** True once after a sign-out; the login page then focuses the email field. */
export function takeLoginFocus(): boolean {
  const focus = focusLoginEmail;
  focusLoginEmail = false;
  return focus;
}

/**
 * Signs out from the account menu and the account page (#173). The device is always signed
 * out: offline the server call is left out and made up for later, and if the server fails
 * online, the login page says so.
 */
export async function signOutAndLeave(router: Router): Promise<void> {
  const outcome = await useSession().logout();
  if (!outcome.ok && outcome.kind === "error") {
    clearSession();
    setNotice("account.logoutFailed");
  }
  focusLoginEmail = true;
  await router.push({ name: "login" });
}

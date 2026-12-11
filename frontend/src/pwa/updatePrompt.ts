import { ref } from "vue";
import type { RegisterSWOptions } from "virtual:pwa-register";

// A new version is announced and only activated on the user's click, so no unsaved input
// is lost by a reload in the middle of editing.
// Source: https://vite-pwa-org.netlify.app/guide/prompt-for-update.html

/** Shape of registerSW from virtual:pwa-register; injected so tests can replace it. */
export type RegisterSW = (
  options: RegisterSWOptions,
) => (reloadPage?: boolean) => Promise<void>;

/** True while a new version is waiting and the notice is not closed. */
export const needRefresh = ref(false);

let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

/** Registers the service worker; a waiting new version sets needRefresh. */
export function registerUpdatePrompt(register: RegisterSW): void {
  updateSW = register({
    immediate: true,
    onNeedRefresh: () => {
      needRefresh.value = true;
    },
  });
}

/** Activates the waiting worker; the page reloads once it has taken over. */
export async function applyUpdate(): Promise<void> {
  needRefresh.value = false;
  await updateSW?.(true);
}

/**
 * Hides the notice; the new version loads with the next visit. Focus returns to returnTo
 * if it is still on the page, else to <main>, so it never falls back to the body.
 */
export function dismiss(returnTo: HTMLElement | null = null): void {
  needRefresh.value = false;
  if (typeof document === "undefined") return;
  const target = returnTo?.isConnected
    ? returnTo
    : document.querySelector<HTMLElement>("main");
  target?.focus();
}

/** Test helper: back to the state before registration. */
export function resetUpdatePrompt(): void {
  needRefresh.value = false;
  updateSW = null;
}

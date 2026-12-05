import { watch, type Ref } from "vue";
import { onSignOut } from "../account/useSession";

/**
 * The archive filter outlives the page, so it is still set after looking at a recipe (#99).
 * It is kept in memory only and reset on sign-out and sign-in, so no other account gets it.
 */
let kept = false;
let resetRegistered = false;

export function useKeptFilter(filter: Ref<boolean>): void {
  if (!resetRegistered) {
    resetRegistered = true;
    onSignOut(() => (kept = false));
  }
  filter.value = kept;
  watch(filter, (value) => (kept = value));
}

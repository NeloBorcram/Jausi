import { ref, type Ref } from "vue";
import type { AccountOutcome } from "./useSession";

/**
 * Account deletion (US-26) in two steps: password, then a separate confirmation.
 * Nothing is sent before the confirmation.
 */
export type DeletionStep = "idle" | "password" | "confirm";

export type AccountDeletion = {
  step: Ref<DeletionStep>;
  /** Opens the password step. */
  start: () => void;
  /** Password entered; moves to the confirmation step. Empty password: REQUIRED, no step change. */
  submitPassword: (password: string) => AccountOutcome;
  /** Cancel at any step; the account stays unchanged and no request is sent. */
  cancel: () => void;
  /** Confirmation: DELETE /account with the password. */
  confirm: () => Promise<AccountOutcome>;
};

export function useAccountDeletion(): AccountDeletion {
  return {
    step: ref<DeletionStep>("idle"),
    start: () => {
      throw new Error("not implemented");
    },
    submitPassword: () => {
      throw new Error("not implemented");
    },
    cancel: () => {
      throw new Error("not implemented");
    },
    confirm: () => Promise.reject(new Error("not implemented")),
  };
}

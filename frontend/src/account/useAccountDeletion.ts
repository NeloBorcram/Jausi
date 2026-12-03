import { ref, type Ref } from "vue";
import { request } from "../api/client";
import { clearSession, toOutcome, type AccountOutcome } from "./useSession";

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
  const step = ref<DeletionStep>("idle");
  let password = "";

  function reset(): void {
    password = "";
    step.value = "idle";
  }

  return {
    step,
    start: () => {
      step.value = "password";
    },
    submitPassword: (value) => {
      if (value === "") {
        return {
          ok: false,
          kind: "error",
          code: "VALIDATION",
          fields: { password: "REQUIRED" },
        };
      }
      password = value;
      step.value = "confirm";
      return { ok: true };
    },
    cancel: reset,
    confirm: async () => {
      if (step.value !== "confirm") {
        return { ok: false, kind: "error", code: "UNKNOWN", fields: {} };
      }
      const result = await request("delete", "/account", {
        body: { password },
      });
      if (!result.ok) {
        const outcome = toOutcome(result);
        if (
          outcome.ok === false &&
          outcome.kind === "error" &&
          outcome.fields.password
        ) {
          step.value = "password";
        }
        return outcome;
      }
      reset();
      clearSession();
      return { ok: true };
    },
  };
}

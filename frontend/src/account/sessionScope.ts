import type { ApiResult } from "../api/client";
import { sessionRevision, useSession } from "./useSession";

/** A response or queued action belongs to the identity and revision at its start. */
export function captureSessionScope(): () => boolean {
  const session = useSession();
  const revision = sessionRevision.value;
  const accountId = session.accountId.value;
  const email = session.email.value;
  return () =>
    sessionRevision.value === revision &&
    session.accountId.value === accountId &&
    (accountId !== null || session.email.value === email);
}

/** Do not display or cache a response from a superseded session. */
export const staleSessionResult: Extract<ApiResult<never>, { ok: false }> = {
  ok: false,
  kind: "error",
  status: 401,
  error: { code: "UNAUTHENTICATED", fields: [] },
};

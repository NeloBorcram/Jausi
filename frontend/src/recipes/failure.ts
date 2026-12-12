import type { ApiError, ApiResult } from "../api/client";
import { isUnreachable } from "../offline/offlineCache";

/** Failed request, translated with errorText() from ../i18n. */
export type Failure = { kind: "offline" } | { kind: "error"; error: ApiError };

/** Converts a failed request into a Failure; a proxy error counts as no connection (US-30). */
export function toFailure(
  result: Extract<ApiResult<unknown>, { ok: false }>,
): Failure {
  return result.kind === "error" && !isUnreachable(result)
    ? { kind: "error", error: result.error }
    : { kind: "offline" };
}

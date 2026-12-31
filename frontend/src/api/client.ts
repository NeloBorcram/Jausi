import { ref } from "vue";
import { recentInteractiveActivity } from "../account/interactiveActivity";
import { i18n } from "../i18n";
import {
  catalogReads,
  personalReads,
  invalidateAfterMutation,
  invalidateSessionReads,
} from "./readCache";
import type { components, paths } from "./schema";

/**
 * Thin wrapper around fetch, typed from api/openapi.yaml (see docs/api.md).
 * It returns language-neutral codes only; the UI translates them (ADR-0006).
 */

type Method = "get" | "post" | "put" | "patch" | "delete";
type Path = keyof paths;
type Operation<P extends Path, M extends Method> = NonNullable<paths[P][M]>;
type IntegrationPath = Exclude<
  Extract<Path, `/v1/${string}`>,
  `/v1/external/${string}`
>;
type BrowserPath = Exclude<Path, `/v1/${string}`>;
type PathWith<M extends Method, Allowed extends Path = BrowserPath> = {
  [P in Allowed]: paths[P][M] extends undefined ? never : P;
}[Allowed];

type Success<R> = R extends { 200: infer A }
  ? A
  : R extends { 201: infer A }
    ? A
    : R extends { 204: unknown }
      ? { content?: never }
      : never;
type JsonContent<A> = A extends { content: { "application/json": infer J } }
  ? J
  : undefined;

export type ResponseData<P extends Path, M extends Method> = JsonContent<
  Success<Operation<P, M>["responses"]>
>;

type PathParams<O> = O extends { parameters: { path: infer Pa } }
  ? [Pa] extends [never | undefined]
    ? { params?: never }
    : { params: Pa }
  : { params?: never };
type QueryParams<O> = O extends { parameters: { query?: infer Q } }
  ? [Q] extends [never | undefined]
    ? { query?: never }
    : { query?: Q }
  : { query?: never };
type RequestBody<O> = O extends {
  requestBody: { content: { "application/json": infer B } };
}
  ? { body: B }
  : O extends { requestBody?: { content: { "application/json": infer B } } }
    ? { body?: B }
    : { body?: never };

export type RequestOptions<P extends Path, M extends Method> = PathParams<
  Operation<P, M>
> &
  QueryParams<Operation<P, M>> &
  RequestBody<Operation<P, M>>;

type ContractError = components["schemas"]["Error"]["error"];
export type FieldError = NonNullable<ContractError["fields"]>[number];
/** UNKNOWN: the response did not follow the contract's error format. */
export type ErrorCode = ContractError["code"] | "UNKNOWN";
export type ApiError = {
  code: ErrorCode;
  fields: FieldError[];
  /** English hint for developers, never shown to users. */
  message?: string;
};

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "error"; status: number; error: ApiError }
  | { ok: false; kind: "offline" };

/** true while the server was unreachable on the last request (NFR-04). */
export const isOffline = ref(false);

/** Proxy answers when the backend is down or restarting; like no connection at all. */
export const UNREACHABLE_STATUS: ReadonlySet<number> = new Set([502, 503, 504]);

/** true while the last answer came from such a proxy instead of the server. */
export const proxyAnswered = ref(false);

/** Counts the browser's connection changes; see connectionChanged(). */
let connectionGeneration = 0;
let authenticationGeneration = 0;

/** Invalidates authentication side effects and retries from the previous session. */
export function authenticationChanged(): void {
  authenticationGeneration++;
  invalidateSessionReads();
}

/**
 * Called on every `offline`/`online` event: a request started before the latest change says
 * nothing about the connection now, so only requests started after it may set isOffline.
 */
export function connectionChanged(): void {
  connectionGeneration++;
  invalidateSessionReads();
}

let unauthenticatedHandler: () => void = () => {};

/** Called on 401 except for failed logins; main.ts redirects to the login page. */
export function onUnauthenticated(handler: () => void): void {
  unauthenticatedHandler = handler;
}

/** Pages that keep unsaved input after a 401; while any holds, a 401 does not run the handler. */
const holds = new Set<{ onHeld?: () => void }>();

/**
 * Keeps the current page on 401 (no sign-out, no redirect) until the returned release is
 * called. A form uses it so an expired session never drops typed input; onHeld tells it
 * about such a 401.
 */
export function holdOnUnauthenticated(onHeld?: () => void): () => void {
  const hold = { onHeld };
  holds.add(hold);
  return () => {
    holds.delete(hold);
  };
}

/** true while a page holds because of unsaved input (a hold that wants to hear of a 401). */
export function isPageHeld(): boolean {
  return [...holds].some((hold) => hold.onHeld !== undefined);
}

const FALLBACK_CODES: Record<number, ErrorCode> = {
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
};

function csrfToken(): string | undefined {
  const cookies = globalThis.document?.cookie ?? "";
  for (const part of cookies.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === "XSRF-TOKEN") return decodeURIComponent(value.join("="));
  }
  return undefined;
}

function buildUrl(
  path: string,
  params?: Record<string, unknown>,
  query?: Record<string, unknown>,
): string {
  const resolved = path.replace(/\{(\w+)\}/g, (_, name: string) =>
    encodeURIComponent(String(params?.[name])),
  );
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) search.set(name, String(value));
  }
  const text = search.toString();
  return `/api${resolved}${text ? `?${text}` : ""}`;
}

function isFieldError(value: unknown): value is FieldError {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as FieldError).field === "string" &&
    typeof (value as FieldError).reason === "string"
  );
}

function parseContractError(value: unknown): ApiError | undefined {
  if (typeof value !== "object" || value === null || !("error" in value)) {
    return undefined;
  }
  const error = (value as { error: unknown }).error;
  if (typeof error !== "object" || error === null) return undefined;
  const { code, message, fields } = error as Record<string, unknown>;
  if (typeof code !== "string") return undefined;
  return {
    code: code as ErrorCode,
    fields: Array.isArray(fields) ? fields.filter(isFieldError) : [],
    ...(typeof message === "string" ? { message } : {}),
  };
}

async function readError(response: Response): Promise<ApiError> {
  try {
    const parsed = parseContractError(await response.json());
    if (parsed) return parsed;
  } catch {
    // body is not JSON in the contract format; fall back below
  }
  return { code: FALLBACK_CODES[response.status] ?? "UNKNOWN", fields: [] };
}

// Keep the legacy browser API and optional integration surface separate. This bounds
// the generic path union for callers and test doubles; both use the same transport.
export async function request<P extends PathWith<M>, M extends Method>(
  method: M,
  path: P,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  ...[options]: {} extends RequestOptions<P, M>
    ? [options?: RequestOptions<P, M>]
    : [options: RequestOptions<P, M>]
): Promise<ApiResult<ResponseData<P, M>>> {
  try {
    return await transport(method, path, options);
  } finally {
    if (method !== "get") invalidateAfterMutation(path);
  }
}

export async function integrationRequest<
  P extends PathWith<M, IntegrationPath>,
  M extends Method,
>(
  method: M,
  path: P,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  ...[options]: {} extends RequestOptions<P, M>
    ? [options?: RequestOptions<P, M>]
    : [options: RequestOptions<P, M>]
): Promise<ApiResult<ResponseData<P, M>>> {
  try {
    return await transport(method, path, options);
  } finally {
    if (method !== "get") invalidateAfterMutation(path);
  }
}

async function transport<P extends Path, M extends Method>(
  method: M,
  path: P,
  options?: RequestOptions<P, M>,
): Promise<ApiResult<ResponseData<P, M>>> {
  // Erase the already-validated generic options before reading them, avoiding
  // a combinatorial union of every operation's request options.
  const rawOptions: unknown = options;
  const { params, query, body } = (rawOptions ?? {}) as {
    params?: Record<string, unknown>;
    query?: Record<string, unknown>;
    body?: unknown;
  };
  // Catalog names come in the UI language (#180, Accept-Language in api/openapi.yaml).
  const headers = new Headers({
    Accept: "application/json",
    "Accept-Language": i18n.global.locale.value,
  });
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (recentInteractiveActivity()) headers.set("X-Jausi-Interactive", "1");
  // Security snapshots and normal-view controls are transient, not connectivity probes. A stale 401
  // must not sign out a newly established session or disturb unsaved input.
  const controlMutation = new Set<string>([
    "/account/deletion",
    "/account/deletion/reauthenticate",
    "/account/sessions/revoke-others",
    "/account/feature-preferences",
    "/shopping-lists/{listId}/guest-link",
    "/admin/users/{accountId}/status",
    "/admin/users/{targetId}/status",
    "/admin/users/{targetId}/roles",
    "/admin/experience-flags/{key}",
    "/admin/cooking-layout",
    "/cooking-layout",
    "/admin/experience-beta",
    "/admin/experience-beta/{targetId}/welcome",
    "/admin/operations",
    "/admin/operations/deletions/{operationId}/retry",
    "/v1/integration-tokens",
    "/v1/integration-tokens/{id}",
    "/v1/catalog/drafts",
    "/v1/catalog/drafts/{id}",
    "/v1/catalog/drafts/{id}/transition",
  ]).has(path);
  const privilegedSnapshot =
    controlMutation ||
    path === "/auth/features" ||
    path === "/auth/normal-view" ||
    path === "/account/preferences" ||
    (method === "get" &&
      (path === "/account/sessions" ||
        path === "/auth/permissions" ||
        path === "/admin/experience-flags" ||
        path === "/admin/audit" ||
        path === "/admin/users"));
  const send = () => {
    const token = method === "get" ? undefined : csrfToken();
    if (token) headers.set("X-XSRF-TOKEN", token);
    return fetch(buildUrl(path, params, query), {
      method: method.toUpperCase(),
      credentials: "same-origin",
      ...(privilegedSnapshot || path.startsWith("/v1/")
        ? { cache: "no-store" as const }
        : {}),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  };

  const generation = connectionGeneration;
  const authentication = authenticationGeneration;
  const current = () => generation === connectionGeneration;
  let response: Response;
  try {
    response = await send();
    // After a browser restart the XSRF-TOKEN cookie is gone while the session may live on (#96).
    // The 403 then delivers a new token, so the same request is sent once more.
    if (
      response.status === 403 &&
      authentication === authenticationGeneration &&
      method !== "get" &&
      !controlMutation &&
      path !== "/auth/normal-view" &&
      path !== "/account/preferences" &&
      !headers.has("X-XSRF-TOKEN") &&
      csrfToken()
    ) {
      response = await send();
    }
  } catch {
    if (current() && !privilegedSnapshot) isOffline.value = true;
    return { ok: false, kind: "offline" };
  }
  const fromProxy = UNREACHABLE_STATUS.has(response.status);
  if (!privilegedSnapshot) proxyAnswered.value = fromProxy;
  // A change that only reached the proxy is the same as no connection (US-30). Loads keep the
  // status, so the pages can decide whether to show the local copy.
  if (fromProxy && method !== "get") {
    if (current() && !privilegedSnapshot) isOffline.value = true;
    return { ok: false, kind: "offline" };
  }
  if (current() && !privilegedSnapshot) isOffline.value = false;

  if (!response.ok) {
    const error = await readError(response);
    if (
      (response.status === 401 || response.status === 403) &&
      authentication === authenticationGeneration
    ) {
      personalReads.clear();
      catalogReads.clear();
    }
    if (
      response.status === 401 &&
      error.code !== "LOGIN_FAILED" &&
      authentication === authenticationGeneration &&
      !privilegedSnapshot
    ) {
      if (holds.size === 0) unauthenticatedHandler();
      else for (const hold of holds) hold.onHeld?.();
    }
    return { ok: false, kind: "error", status: response.status, error };
  }
  if (response.status === 204) {
    return { ok: true, data: undefined as ResponseData<P, M> };
  }
  try {
    const data = (await response.json()) as unknown;
    return { ok: true, data: data as ResponseData<P, M> };
  } catch {
    // e.g. an HTML page from a proxy or a cut-off body: not the contract's success response
    return {
      ok: false,
      kind: "error",
      status: response.status,
      error: { code: "UNKNOWN", fields: [] },
    };
  }
}

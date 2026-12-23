import { ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createAdminAudit } from "./useAdminAudit";
import type { ApiResult, ResponseData } from "../api/client";
import type { SessionState } from "./useSession";

type Events = ResponseData<"/admin/audit", "get">;
type AuditResult = ApiResult<Events>;

const admin = { adminConsole: true, roles: ["USER", "ADMIN"] };
const events: Events = [
  {
    id: 2,
    actorAccountId: 42,
    targetAccountId: 43,
    action: "ACCOUNT_SUSPEND",
    occurredAt: "2026-12-01T10:00:00Z",
    outcome: "SUCCESS",
  },
  {
    id: 1,
    actorAccountId: 42,
    targetAccountId: null,
    action: "AUDIT_READ",
    occurredAt: "2026-12-01T09:00:00Z",
    outcome: "SUCCESS",
  },
];

function pending() {
  let finish: (value: AuditResult) => void = () => {};
  const promise = new Promise<AuditResult>((resolve) => (finish = resolve));
  return { promise, finish };
}

function fixture(permission: unknown = admin) {
  const session = {
    state: ref<SessionState>("signedIn"),
    email: ref<string | null>("first@example.org"),
  };
  const permissions = ref<unknown>(permission);
  const revision = ref(0);
  const offline = ref(false);
  const loadAudit = vi.fn<() => Promise<AuditResult>>();
  loadAudit.mockResolvedValue({ ok: true, data: events });
  const audit = createAdminAudit(
    session,
    permissions,
    loadAudit,
    revision,
    offline,
  );
  return { session, permissions, revision, offline, loadAudit, audit };
}

describe("admin audit data", () => {
  it.each(["OWNER", "ADMIN", "MODERATOR"])(
    "requests only server-scoped rows for %s",
    async (role) => {
      const { audit, loadAudit } = fixture({
        adminConsole: true,
        roles: ["USER", role],
      });
      expect(audit.rows.value).toEqual([]);
      await audit.refresh();
      expect(loadAudit).toHaveBeenCalledOnce();
      expect(loadAudit).toHaveBeenCalledWith();
      expect(audit.rows.value).toEqual(events);
      expect(audit.loading.value).toBe(false);
    },
  );

  it.each([
    null,
    {},
    { adminConsole: false, roles: ["USER", "OWNER"] },
    { adminConsole: true, roles: ["USER"] },
    { adminConsole: true, roles: ["USER", "DEV"] },
    { adminConsole: true, roles: ["OWNER"] },
    { adminConsole: true, roles: ["USER", "ADMIN", "OTHER"] },
    { adminConsole: true, roles: "OWNER" },
  ])("fails closed without a suitable server permission: %j", async (grant) => {
    const { audit, loadAudit } = fixture(grant);
    await audit.refresh();
    expect(loadAudit).not.toHaveBeenCalled();
    expect(audit.rows.value).toEqual([]);
  });

  it.each(["signedOut", "unknown"] as const)(
    "does not request audit rows in the %s session state",
    async (state) => {
      const { audit, loadAudit, session } = fixture();
      session.state.value = state;
      await audit.refresh();
      expect(loadAudit).not.toHaveBeenCalled();
      expect(audit.rows.value).toEqual([]);
    },
  );

  it("does not request audit rows while offline", async () => {
    const { audit, offline, loadAudit } = fixture();
    offline.value = true;
    await audit.refresh();
    expect(loadAudit).not.toHaveBeenCalled();
    expect(audit.rows.value).toEqual([]);
  });

  it("clears old rows before fetching and accepts a successful empty response", async () => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    expect(audit.rows.value).toEqual(events);
    const response = pending();
    loadAudit.mockReturnValueOnce(response.promise);
    const refresh = audit.refresh();
    expect(audit.rows.value).toEqual([]);
    expect(audit.loading.value).toBe(true);
    response.finish({ ok: true, data: [] });
    await refresh;
    expect(audit.rows.value).toEqual([]);
    expect(audit.loading.value).toBe(false);
  });

  it.each<AuditResult>([
    { ok: false, kind: "offline" },
    {
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED", fields: [] },
    },
    {
      ok: false,
      kind: "error",
      status: 403,
      error: { code: "FORBIDDEN", fields: [] },
    },
    {
      ok: false,
      kind: "error",
      status: 503,
      error: { code: "UNKNOWN", fields: [] },
    },
  ])("does not retain rows after a failed refresh: %j", async (failure) => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    loadAudit.mockResolvedValueOnce(failure);
    await audit.refresh();
    expect(audit.rows.value).toEqual([]);
    expect(audit.loading.value).toBe(false);
  });

  it("clears rows if a request rejects", async () => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    loadAudit.mockRejectedValueOnce(new Error("unavailable"));
    await audit.refresh();
    expect(audit.rows.value).toEqual([]);
    expect(audit.loading.value).toBe(false);
  });

  it("clears rows when a server permission is lost", async () => {
    const { audit, permissions } = fixture();
    await audit.refresh();
    permissions.value = { adminConsole: true, roles: ["USER", "DEV"] };
    expect(audit.rows.value).toEqual([]);
  });

  it("clears rows on account switch", async () => {
    const { audit, session } = fixture();
    await audit.refresh();
    session.email.value = "second@example.org";
    expect(audit.rows.value).toEqual([]);
  });

  it("clears rows on network loss", async () => {
    const { audit, offline } = fixture();
    await audit.refresh();
    offline.value = true;
    expect(audit.rows.value).toEqual([]);
  });

  it("ignores in-flight rows after logout", async () => {
    const { audit, session, loadAudit } = fixture();
    const response = pending();
    loadAudit.mockReturnValueOnce(response.promise);
    const refresh = audit.refresh();
    session.state.value = "signedOut";
    session.email.value = null;
    response.finish({ ok: true, data: events });
    await refresh;
    expect(audit.rows.value).toEqual([]);
  });

  it("ignores in-flight rows after a new session with the same e-mail", async () => {
    const { audit, revision, loadAudit } = fixture();
    const response = pending();
    loadAudit.mockReturnValueOnce(response.promise);
    const refresh = audit.refresh();
    revision.value++;
    response.finish({ ok: true, data: events });
    await refresh;
    expect(audit.rows.value).toEqual([]);
  });

  it("ignores in-flight rows from a superseded request", async () => {
    const { audit, loadAudit } = fixture();
    const response = pending();
    loadAudit.mockReturnValueOnce(response.promise);
    const older = audit.refresh();
    loadAudit.mockResolvedValueOnce({ ok: true, data: [] });
    await audit.refresh();
    response.finish({ ok: true, data: events });
    await older;
    expect(audit.rows.value).toEqual([]);
    expect(audit.loading.value).toBe(false);
  });

  it("ignores in-flight rows when permission is invalidated", async () => {
    const { audit, permissions, loadAudit } = fixture();
    const response = pending();
    loadAudit.mockReturnValueOnce(response.promise);
    const refresh = audit.refresh();
    permissions.value = null;
    response.finish({ ok: true, data: events });
    await refresh;
    expect(audit.rows.value).toEqual([]);
  });
});

import { ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createAdminAudit } from "./useAdminAudit";
import type { ApiResult, ResponseData } from "../api/client";
import type { SessionState } from "./useSession";

type Events = ResponseData<"/admin/audit", "get">;
const rows: Events = [
  {
    id: 8,
    actorAccountId: 42,
    targetAccountId: 43,
    action: "ACCOUNT_SUSPEND",
    occurredAt: "2026-12-01T10:00:00Z",
    outcome: "SUCCESS",
  },
  {
    id: 7,
    actorAccountId: 420,
    targetAccountId: 43,
    action: "ACCOUNT_SUSPEND",
    occurredAt: "2026-12-01T09:00:00Z",
    outcome: "DENIED",
  },
  {
    id: 6,
    actorAccountId: 42,
    targetAccountId: 430,
    action: "ROLE_CHANGE",
    occurredAt: "2026-12-01T08:00:00Z",
    outcome: "SUCCESS",
  },
  {
    id: 5,
    actorAccountId: 42,
    targetAccountId: null,
    action: "AUDIT_READ",
    occurredAt: "2026-12-01T07:00:00Z",
    outcome: "SUCCESS",
  },
];

function fixture() {
  const session = {
    state: ref<SessionState>("signedIn"),
    email: ref<string | null>("first@example.org"),
  };
  const permissions = ref<unknown>({
    adminConsole: true,
    roles: ["USER", "ADMIN"],
  });
  const revision = ref(0);
  const offline = ref(false);
  const loadAudit = vi.fn<() => Promise<ApiResult<Events>>>();
  loadAudit.mockResolvedValue({ ok: true, data: rows });
  const audit = createAdminAudit(
    session,
    permissions,
    loadAudit,
    revision,
    offline,
  );
  return { session, permissions, revision, offline, loadAudit, audit };
}

describe("filters on server-returned audit rows", () => {
  it("uses exact account IDs, not substrings and never includes a null target in a target filter", async () => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    expect(audit.visibleRows.value).toEqual(rows);
    audit.actorFilter.value = "42";
    expect(audit.visibleRows.value.map((row) => row.id)).toEqual([8, 6, 5]);
    audit.targetFilter.value = "43";
    expect(audit.visibleRows.value.map((row) => row.id)).toEqual([8]);
    audit.actorFilter.value = "";
    expect(audit.visibleRows.value.map((row) => row.id)).toEqual([8, 7]);
    audit.targetFilter.value = "";
    expect(audit.visibleRows.value).toEqual(rows);
    expect(audit.rows.value).toEqual(rows);
    expect(loadAudit).toHaveBeenCalledOnce();
    expect(loadAudit).toHaveBeenCalledWith();
  });

  it("combines local account filters with action and outcome", async () => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    audit.targetFilter.value = "43";
    audit.actionFilter.value = "ACCOUNT_SUSPEND";
    audit.outcomeFilter.value = "DENIED";
    expect(audit.visibleRows.value.map((row) => row.id)).toEqual([7]);
    audit.actorFilter.value = "42";
    expect(audit.visibleRows.value).toEqual([]);
    audit.outcomeFilter.value = "SUCCESS";
    expect(audit.visibleRows.value.map((row) => row.id)).toEqual([8]);
    audit.actionFilter.value = "ROLE_CHANGE";
    expect(audit.visibleRows.value).toEqual([]);
    expect(loadAudit).toHaveBeenCalledOnce();
  });

  it.each([
    "042",
    " 42",
    "42 ",
    "+42",
    "-42",
    "42.0",
    "4.2e1",
    "0x2a",
    "0",
    "abc",
    "9007199254740992",
  ])("rejects a non-canonical or unsafe ID: %s", async (value) => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    audit.actorFilter.value = value;
    expect(audit.visibleRows.value).toEqual([]);
    audit.actorFilter.value = "";
    audit.targetFilter.value = value;
    expect(audit.visibleRows.value).toEqual([]);
    expect(loadAudit).toHaveBeenCalledOnce();
  });

  it("clears every filter and rows before a fresh request and on explicit invalidation", async () => {
    const { audit, loadAudit } = fixture();
    await audit.refresh();
    const setFilters = () => {
      audit.actorFilter.value = "42";
      audit.targetFilter.value = "43";
      audit.actionFilter.value = "ACCOUNT_SUSPEND";
      audit.outcomeFilter.value = "SUCCESS";
    };
    const assertCleared = () => {
      expect(audit.actorFilter.value).toBe("");
      expect(audit.targetFilter.value).toBe("");
      expect(audit.actionFilter.value).toBe("");
      expect(audit.outcomeFilter.value).toBe("");
      expect(audit.visibleRows.value).toEqual([]);
    };
    setFilters();
    let finish: (value: ApiResult<Events>) => void = () => {};
    loadAudit.mockReturnValueOnce(
      new Promise<ApiResult<Events>>((resolve) => (finish = resolve)),
    );
    const refresh = audit.refresh();
    assertCleared();
    finish({ ok: true, data: rows });
    await refresh;
    expect(audit.visibleRows.value).toEqual(rows);
    setFilters();
    audit.invalidate();
    assertCleared();
  });

  it.each(["session", "revision", "permission", "offline"] as const)(
    "forgets filter state and rows on %s invalidation",
    async (change) => {
      const fixtureState = fixture();
      const { audit } = fixtureState;
      await audit.refresh();
      audit.actorFilter.value = "42";
      audit.targetFilter.value = "43";
      audit.actionFilter.value = "ACCOUNT_SUSPEND";
      audit.outcomeFilter.value = "SUCCESS";
      switch (change) {
        case "session":
          fixtureState.session.email.value = "second@example.org";
          break;
        case "revision":
          fixtureState.revision.value++;
          break;
        case "permission":
          fixtureState.permissions.value = null;
          break;
        case "offline":
          fixtureState.offline.value = true;
          break;
      }
      expect(audit.actorFilter.value).toBe("");
      expect(audit.targetFilter.value).toBe("");
      expect(audit.actionFilter.value).toBe("");
      expect(audit.outcomeFilter.value).toBe("");
      expect(audit.visibleRows.value).toEqual([]);
    },
  );
});

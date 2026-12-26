import { ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import type { ApiResult, ResponseData } from "../api/client";
import { createAdminUserDirectory } from "./useAdminUserDirectory";
import type { SessionState } from "./useSession";

type Directory = ResponseData<"/admin/users", "get">;
type DirectoryResult = ApiResult<Directory>;
const allowed = {
  adminConsole: true,
  adminUsers: true,
  roles: ["USER", "OWNER"],
};
const result: Directory = {
  users: [
    {
      accountId: 42,
      email: "first@example.org",
      enabled: true,
      roles: ["USER", "ADMIN"],
    },
    {
      accountId: 43,
      email: "second@example.org",
      enabled: false,
      roles: ["USER"],
    },
  ],
  truncated: true,
};

function pending() {
  let finish: (value: DirectoryResult) => void = () => {};
  const promise = new Promise<DirectoryResult>((resolve) => (finish = resolve));
  return { promise, finish };
}

function fixture(permission: unknown = allowed) {
  const session = {
    state: ref<SessionState>("signedIn"),
    email: ref<string | null>("owner@example.org"),
  };
  const permissions = ref<unknown>(permission);
  const revision = ref(0);
  const offline = ref(false);
  const loadUsers =
    vi.fn<(q: string, limit: number) => Promise<DirectoryResult>>();
  loadUsers.mockResolvedValue({ ok: true, data: result });
  const directory = createAdminUserDirectory(
    session,
    permissions,
    loadUsers,
    revision,
    offline,
  );
  return { session, permissions, revision, offline, loadUsers, directory };
}

describe("admin user directory", () => {
  it("only requests an overview after an explicit owner action", async () => {
    const { directory, loadUsers, permissions } = fixture();
    expect(loadUsers).not.toHaveBeenCalled();
    await directory.browse();
    expect(loadUsers).toHaveBeenCalledWith("", 10);
    expect(directory.rows.value).toHaveLength(2);
    permissions.value = { ...allowed, roles: ["USER", "ADMIN"] };
    await directory.browse();
    expect(loadUsers).toHaveBeenCalledTimes(1);
    expect(directory.rows.value).toHaveLength(0);
  });
  it("pages through owner results without broadening admin access", async () => {
    const { directory, loadUsers, permissions } = fixture();
    const second = {
      users: [{ ...result.users[1], accountId: 44 }],
      truncated: false,
    };
    loadUsers.mockResolvedValueOnce({ ok: true, data: result });
    loadUsers.mockResolvedValueOnce({ ok: true, data: second });
    await directory.browse();
    expect(directory.hasNext.value).toBe(true);
    await directory.nextPage();
    expect(loadUsers).toHaveBeenLastCalledWith("", 10, 43);
    expect(directory.rows.value[0]?.accountId).toBe(44);
    expect(directory.pageNumber.value).toBe(2);
    expect(directory.hasNext.value).toBe(false);
    await directory.previousPage();
    expect(loadUsers).toHaveBeenLastCalledWith("", 10);
    expect(directory.pageNumber.value).toBe(1);
    permissions.value = { ...allowed, roles: ["USER", "ADMIN"] };
    await directory.search("first");
    expect(directory.hasNext.value).toBe(false);
    const calls = loadUsers.mock.calls.length;
    await directory.nextPage();
    expect(loadUsers).toHaveBeenCalledTimes(calls);
  });

  it.each(["OWNER", "ADMIN"])(
    "accepts an explicit server grant and bounded search for %s",
    async (role) => {
      const { directory, loadUsers } = fixture({
        ...allowed,
        roles: ["USER", role],
      });
      expect(directory.allowed.value).toBe(true);
      expect(directory.rows.value).toEqual([]);
      expect(loadUsers).not.toHaveBeenCalled();
      await directory.search("  first@example.org  ");
      expect(loadUsers).toHaveBeenCalledOnce();
      expect(loadUsers).toHaveBeenCalledWith("first@example.org", 25);
      expect(directory.rows.value).toEqual(result.users);
      expect(directory.truncated.value).toBe(true);
      expect(directory.status.value).toBe("ready");
    },
  );

  it.each([
    null,
    {},
    { adminConsole: true, roles: ["USER", "OWNER"] },
    { ...allowed, adminUsers: false },
    { ...allowed, adminUsers: "true" },
    { ...allowed, adminConsole: false },
    { ...allowed, roles: ["USER"] },
    { ...allowed, roles: ["USER", "MODERATOR"] },
    { ...allowed, roles: ["USER", "DEV"] },
    { ...allowed, roles: ["OWNER"] },
    { ...allowed, roles: ["USER", "ADMIN", "OTHER"] },
    { ...allowed, roles: "OWNER" },
  ])(
    "fails closed without explicit directory permission: %j",
    async (grant) => {
      const { directory, loadUsers } = fixture(grant);
      expect(directory.allowed.value).toBe(false);
      await directory.search("first");
      expect(loadUsers).not.toHaveBeenCalled();
      expect(directory.rows.value).toEqual([]);
      expect(directory.truncated.value).toBe(false);
    },
  );

  it.each(["", "  ", "x", "x".repeat(255)])(
    "does not search invalid-length input or retain previous results",
    async (query) => {
      const { directory, loadUsers } = fixture();
      await directory.search("first");
      await directory.search(query);
      expect(loadUsers).toHaveBeenCalledOnce();
      expect(directory.rows.value).toEqual([]);
      expect(directory.truncated.value).toBe(false);
    },
  );

  it.each(["signedOut", "unknown"] as const)(
    "does not search in the %s session state",
    async (state) => {
      const { directory, loadUsers, session } = fixture();
      session.state.value = state;
      expect(directory.allowed.value).toBe(false);
      await directory.search("first");
      expect(loadUsers).not.toHaveBeenCalled();
    },
  );

  it("does not search while offline", async () => {
    const { directory, loadUsers, offline } = fixture();
    offline.value = true;
    await directory.search("first");
    expect(loadUsers).not.toHaveBeenCalled();
    expect(directory.rows.value).toEqual([]);
  });

  it("clears old rows during loading and distinguishes empty results from failure", async () => {
    const { directory, loadUsers } = fixture();
    await directory.search("first");
    const response = pending();
    loadUsers.mockReturnValueOnce(response.promise);
    const request = directory.search("second");
    expect(directory.rows.value).toEqual([]);
    expect(directory.truncated.value).toBe(false);
    expect(directory.loading.value).toBe(true);
    response.finish({ ok: true, data: { users: [], truncated: false } });
    await request;
    expect(directory.status.value).toBe("ready");
    expect(directory.loading.value).toBe(false);
  });

  it.each<DirectoryResult>([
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
  ])("clears results and truncation on failure: %j", async (failure) => {
    const { directory, loadUsers } = fixture();
    await directory.search("first");
    loadUsers.mockResolvedValueOnce(failure);
    await directory.search("second");
    expect(directory.rows.value).toEqual([]);
    expect(directory.truncated.value).toBe(false);
    expect(directory.status.value).toBe("unavailable");
  });

  it("clears results when the loader throws", async () => {
    const { directory, loadUsers } = fixture();
    await directory.search("first");
    loadUsers.mockRejectedValueOnce(new Error("unavailable"));
    await directory.search("second");
    expect(directory.rows.value).toEqual([]);
    expect(directory.truncated.value).toBe(false);
    expect(directory.status.value).toBe("unavailable");
  });

  it.each([
    null,
    [],
    { users: result.users, truncated: "true" },
    { users: [{ ...result.users[0], accountId: 1.5 }], truncated: false },
    { users: [{ ...result.users[0], enabled: "true" }], truncated: false },
    { users: [{ ...result.users[0], roles: ["UNKNOWN"] }], truncated: false },
    { users: [{ ...result.users[0], email: null }], truncated: false },
  ])("rejects malformed or unknown-scope responses: %j", async (data) => {
    const { directory, loadUsers } = fixture();
    loadUsers.mockResolvedValueOnce({ ok: true, data } as DirectoryResult);
    await directory.search("first");
    expect(directory.rows.value).toEqual([]);
    expect(directory.truncated.value).toBe(false);
    expect(directory.status.value).toBe("unavailable");
  });

  it("retains only contract fields and never stores search text or account rows", async () => {
    const store = vi.fn();
    const storage = { getItem: vi.fn(), setItem: store, removeItem: vi.fn() };
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", storage);
    try {
      const { directory, loadUsers, session } = fixture();
      loadUsers.mockResolvedValueOnce({
        ok: true,
        data: {
          users: [{ ...result.users[0], privateMetadata: "unexpected" }],
          truncated: false,
        },
      } as unknown as DirectoryResult);
      await directory.search("first@example.org");
      expect(directory.rows.value).toEqual([result.users[0]]);
      session.email.value = "other@example.org";
      expect(directory.rows.value).toEqual([]);
      expect(store).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["account", "logout", "revision", "offline", "permission"] as const)(
    "ignores delayed results after %s invalidation",
    async (change) => {
      const { directory, loadUsers, session, permissions, offline, revision } =
        fixture();
      const response = pending();
      loadUsers.mockReturnValueOnce(response.promise);
      const request = directory.search("first");
      if (change === "account") session.email.value = "second@example.org";
      if (change === "logout") session.state.value = "signedOut";
      if (change === "revision") revision.value++;
      if (change === "offline") offline.value = true;
      if (change === "permission")
        permissions.value = { ...allowed, adminUsers: false };
      response.finish({ ok: true, data: result });
      await request;
      expect(directory.rows.value).toEqual([]);
      expect(directory.truncated.value).toBe(false);
      expect(directory.loading.value).toBe(false);
    },
  );

  it("ignores superseded results and explicit invalidation", async () => {
    const { directory, loadUsers } = fixture();
    const response = pending();
    loadUsers.mockReturnValueOnce(response.promise);
    const old = directory.search("first");
    loadUsers.mockResolvedValueOnce({
      ok: true,
      data: { users: [], truncated: false },
    });
    await directory.search("second");
    response.finish({ ok: true, data: result });
    await old;
    expect(directory.rows.value).toEqual([]);
    const delayed = pending();
    loadUsers.mockReturnValueOnce(delayed.promise);
    const request = directory.search("first");
    directory.invalidate();
    delayed.finish({ ok: true, data: result });
    await request;
    expect(directory.rows.value).toEqual([]);
    expect(directory.truncated.value).toBe(false);
  });
});

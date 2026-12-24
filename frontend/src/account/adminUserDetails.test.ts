import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import type { ApiResult, ResponseData } from "../api/client";
import { createAdminUserDirectory } from "./useAdminUserDirectory";
import type { Session } from "./useSession";

type Directory = ResponseData<"/admin/users", "get">;
const result: Directory = {
  users: [
    {
      accountId: 1,
      email: "one@example.org",
      enabled: true,
      roles: ["USER", "ADMIN"],
    },
    { accountId: 2, email: "two@example.org", enabled: false, roles: ["USER"] },
    {
      accountId: 3,
      email: "three@example.org",
      enabled: true,
      roles: ["USER"],
    },
  ],
  truncated: true,
};

function fixture() {
  const scope = effectScope();
  const session: Pick<Session, "state" | "email"> = {
    state: ref("signedIn"),
    email: ref("owner@example.org"),
  };
  const permissions = ref<unknown>({
    adminConsole: true,
    adminUsers: true,
    roles: ["USER", "OWNER"],
  });
  const revision = ref(0);
  const offline = ref(false);
  const load = vi.fn(async (): Promise<ApiResult<Directory>> => ({
    ok: true,
    data: result,
  }));
  const directory = scope.run(() =>
    createAdminUserDirectory(session, permissions, load, revision, offline),
  )!;
  return { scope, permissions, revision, offline, load, directory };
}

describe("read-only details and result overview", () => {
  it("summarizes only the visible subset without hidden or extra network reads", async () => {
    const { scope, directory, load } = fixture();
    try {
      expect(directory.resultSummary.value).toEqual({
        total: 0,
        enabled: 0,
        disabled: 0,
      });
      await directory.search("example.org");
      expect(directory.resultSummary.value).toEqual({
        total: 3,
        enabled: 2,
        disabled: 1,
      });
      directory.statusFilter.value = "enabled";
      expect(directory.resultSummary.value).toEqual({
        total: 2,
        enabled: 2,
        disabled: 0,
      });
      directory.roleFilter.value = "ADMIN";
      expect(directory.resultSummary.value).toEqual({
        total: 1,
        enabled: 1,
        disabled: 0,
      });
      expect(directory.truncated.value).toBe(true);
      expect(load).toHaveBeenCalledOnce();
    } finally {
      scope.stop();
    }
  });

  it("selects only a visible account and toggles a single detail without new requests", async () => {
    const { scope, directory, load } = fixture();
    try {
      directory.toggleAccount(1);
      expect(directory.selectedAccountId.value).toBeNull();
      await directory.search("example.org");
      directory.toggleAccount(1);
      expect(directory.selectedAccountId.value).toBe(1);
      directory.toggleAccount(2);
      expect(directory.selectedAccountId.value).toBe(2);
      directory.toggleAccount(2);
      expect(directory.selectedAccountId.value).toBeNull();
      directory.toggleAccount(99);
      expect(directory.selectedAccountId.value).toBeNull();
      directory.statusFilter.value = "enabled";
      directory.toggleAccount(2);
      expect(directory.selectedAccountId.value).toBeNull();
      directory.toggleAccount(3);
      expect(directory.selectedAccountId.value).toBe(3);
      directory.roleFilter.value = "ADMIN";
      expect(directory.selectedAccountId.value).toBeNull();
      directory.roleFilter.value = "";
      expect(directory.selectedAccountId.value).toBeNull();
      expect(load).toHaveBeenCalledOnce();
    } finally {
      scope.stop();
    }
  });

  it("clears selection and overview on new searches, revoked permissions and stale session state", async () => {
    const { scope, directory, revision, permissions, offline, load } =
      fixture();
    try {
      await directory.search("example.org");
      directory.toggleAccount(2);
      await directory.search("example");
      expect(directory.selectedAccountId.value).toBeNull();
      directory.toggleAccount(1);
      revision.value++;
      expect(directory.selectedAccountId.value).toBeNull();
      expect(directory.resultSummary.value).toEqual({
        total: 0,
        enabled: 0,
        disabled: 0,
      });
      await directory.search("example.org");
      directory.toggleAccount(3);
      offline.value = true;
      expect(directory.selectedAccountId.value).toBeNull();
      offline.value = false;
      await directory.search("example.org");
      directory.toggleAccount(1);
      permissions.value = null;
      expect(directory.selectedAccountId.value).toBeNull();
      expect(directory.resultSummary.value).toEqual({
        total: 0,
        enabled: 0,
        disabled: 0,
      });
      directory.toggleAccount(1);
      expect(directory.selectedAccountId.value).toBeNull();
      expect(load).toHaveBeenCalledTimes(4);
    } finally {
      scope.stop();
    }
  });
});

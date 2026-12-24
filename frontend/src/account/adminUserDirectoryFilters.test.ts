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
    {
      accountId: 2,
      email: "two@example.org",
      enabled: false,
      roles: ["USER", "ADMIN"],
    },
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
  return { scope, session, permissions, revision, offline, load, directory };
}

describe("local directory filters", () => {
  it("combines the enabled status and role without fetching, mutating or hiding truncation", async () => {
    const { scope, directory, load } = fixture();
    try {
      await directory.search("example.org");
      expect(directory.visibleRows.value.map((row) => row.accountId)).toEqual([
        1, 2, 3,
      ]);
      directory.statusFilter.value = "enabled";
      expect(directory.visibleRows.value.map((row) => row.accountId)).toEqual([
        1, 3,
      ]);
      directory.roleFilter.value = "ADMIN";
      expect(directory.visibleRows.value.map((row) => row.accountId)).toEqual([
        1,
      ]);
      directory.statusFilter.value = "disabled";
      expect(directory.visibleRows.value.map((row) => row.accountId)).toEqual([
        2,
      ]);
      directory.roleFilter.value = "OWNER";
      expect(directory.visibleRows.value).toEqual([]);
      expect(directory.rows.value).toHaveLength(3);
      expect(directory.truncated.value).toBe(true);
      expect(load).toHaveBeenCalledOnce();
    } finally {
      scope.stop();
    }
  });

  it("resets filters on a new search and on session/access/offline invalidation", async () => {
    const { scope, directory, load, revision, offline, permissions } =
      fixture();
    try {
      await directory.search("example.org");
      directory.statusFilter.value = "enabled";
      directory.roleFilter.value = "ADMIN";
      await directory.search("example");
      expect(directory.statusFilter.value).toBe("");
      expect(directory.roleFilter.value).toBe("");
      expect(directory.visibleRows.value).toHaveLength(3);

      directory.statusFilter.value = "disabled";
      directory.roleFilter.value = "ADMIN";
      revision.value++;
      expect(directory.visibleRows.value).toEqual([]);
      expect(directory.statusFilter.value).toBe("");
      expect(directory.roleFilter.value).toBe("");

      await directory.search("example.org");
      directory.roleFilter.value = "ADMIN";
      offline.value = true;
      expect(directory.visibleRows.value).toEqual([]);
      expect(directory.roleFilter.value).toBe("");

      offline.value = false;
      await directory.search("example.org");
      directory.statusFilter.value = "enabled";
      permissions.value = null;
      expect(directory.visibleRows.value).toEqual([]);
      expect(directory.statusFilter.value).toBe("");
      expect(load).toHaveBeenCalledTimes(4);
    } finally {
      scope.stop();
    }
  });
});

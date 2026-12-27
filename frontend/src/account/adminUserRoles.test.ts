import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createAdminUserRoles } from "./adminUserRoles";
function fixture() {
  const scope = effectScope(),
    revision = ref(0),
    offline = ref(false);
  const permissions = ref<unknown>({
    roles: ["USER", "OWNER"],
    adminConsole: true,
    adminUsers: true,
    adminRoles: true,
  });
  const target = ref<unknown>({
    accountId: 8,
    email: "member@example.org",
    roles: ["USER"],
    enabled: true,
  });
  const submit =
    vi.fn<(id: number, role: string, granted: boolean) => Promise<unknown>>();
  const action = scope.run(() =>
    createAdminUserRoles(
      { state: ref("signedIn" as const), email: ref("owner@example.org") },
      permissions,
      target,
      submit,
      revision,
      offline,
    ),
  )!;
  return { scope, revision, offline, permissions, target, submit, action };
}
describe("confirmed role management", () => {
  it("requires OWNER capability and explicit confirmation, then submits once", async () => {
    const f = fixture();
    f.submit.mockResolvedValue({ outcome: "COMPLETE" });
    await f.action.confirm();
    expect(f.submit).not.toHaveBeenCalled();
    f.action.prepare("ADMIN", true);
    expect(f.action.status.value).toBe("confirming");
    await Promise.all([f.action.confirm(), f.action.confirm()]);
    expect(f.submit).toHaveBeenCalledExactlyOnceWith(8, "ADMIN", true);
    expect(f.action.status.value).toBe("complete");
    f.scope.stop();
  });
  it("rejects USER and absent approval; admin may only grant or revoke Moderator", () => {
    const f = fixture();
    f.action.prepare("USER", true);
    expect(f.action.status.value).toBe("idle");
    f.permissions.value = {
      roles: ["USER", "ADMIN"],
      adminConsole: true,
      adminUsers: true,
      adminRoles: true,
    };
    expect(f.action.allowed.value).toBe(true);
    f.action.prepare("ADMIN", true);
    expect(f.action.status.value).toBe("idle");
    f.action.prepare("MODERATOR", true);
    expect(f.action.status.value).toBe("confirming");
    f.action.cancel();
    f.target.value = {
      accountId: 8,
      email: "member@example.org",
      roles: ["USER", "MODERATOR"],
      enabled: true,
    };
    f.action.prepare("MODERATOR", false);
    expect(f.action.status.value).toBe("confirming");
    f.target.value = {
      accountId: 8,
      email: "member@example.org",
      roles: ["USER", "DEV", "MODERATOR"],
      enabled: true,
    };
    expect(f.action.allowed.value).toBe(false);
    f.permissions.value = {
      roles: ["USER", "OWNER"],
      adminConsole: true,
      adminUsers: true,
    };
    expect(f.action.allowed.value).toBe(false);
    f.scope.stop();
  });
  it("never repeats an unknown write and discards late results after target or session changes", async () => {
    const f = fixture();
    let done!: (v: unknown) => void;
    f.submit.mockReturnValue(new Promise((r) => (done = r)));
    f.action.prepare("OWNER", true);
    const pending = f.action.confirm();
    f.revision.value++;
    done({ outcome: "COMPLETE" });
    await pending;
    expect(f.action.status.value).toBe("idle");
    f.submit.mockRejectedValue(new Error("unavailable"));
    f.action.prepare("ADMIN", true);
    await f.action.confirm();
    await f.action.confirm();
    expect(f.action.status.value).toBe("pending");
    expect(f.submit).toHaveBeenCalledTimes(2);
    f.scope.stop();
  });
});

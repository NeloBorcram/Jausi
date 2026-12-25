import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createAdminUserStatus } from "./adminUserStatus";

const member = {
  accountId: 8,
  email: "member@example.org",
  enabled: true,
  roles: ["USER"],
};
function fixture() {
  const scope = effectScope();
  const state = ref<"unknown" | "signedIn" | "signedOut">("signedIn");
  const email = ref<string | null>("owner@example.org");
  const permissions = ref<unknown>({
    roles: ["USER", "OWNER"],
    adminConsole: true,
    adminUsers: true,
    adminActions: true,
  });
  const target = ref<unknown>({ ...member, roles: [...member.roles] });
  const revision = ref(0),
    offline = ref(false);
  const submit =
    vi.fn<(accountId: number, enabled: boolean) => Promise<unknown>>();
  const action = scope.run(() =>
    createAdminUserStatus(
      { state, email },
      permissions,
      target,
      submit,
      revision,
      offline,
    ),
  )!;
  return {
    scope,
    state,
    email,
    permissions,
    target,
    revision,
    offline,
    submit,
    action,
  };
}
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("confirmed administrative account status", () => {
  it("requires separate confirmation and sends only the selected account and desired state", async () => {
    const f = fixture();
    try {
      f.submit.mockResolvedValue({ outcome: "COMPLETE" });
      await f.action.confirm();
      expect(f.submit).not.toHaveBeenCalled();
      f.action.prepare(false);
      expect(f.action.status.value).toBe("confirming");
      expect(f.submit).not.toHaveBeenCalled();
      await f.action.confirm();
      expect(f.submit).toHaveBeenCalledExactlyOnceWith(8, false);
      expect(f.action.status.value).toBe("complete");
    } finally {
      f.scope.stop();
    }
  });
  it("allows explicit resume of a currently disabled member", async () => {
    const f = fixture();
    try {
      f.target.value = { ...member, enabled: false };
      f.submit.mockResolvedValue({ outcome: "COMPLETE" });
      f.action.prepare(true);
      await f.action.confirm();
      expect(f.submit).toHaveBeenCalledExactlyOnceWith(8, true);
    } finally {
      f.scope.stop();
    }
  });
  it("cancel and a no-op status change never dispatch", async () => {
    const f = fixture();
    try {
      f.action.prepare(true);
      await f.action.confirm();
      f.action.prepare(false);
      f.action.cancel();
      await f.action.confirm();
      expect(f.submit).not.toHaveBeenCalled();
      expect(f.action.status.value).toBe("idle");
    } finally {
      f.scope.stop();
    }
  });
  it.each([
    null,
    { roles: ["USER", "OWNER"], adminConsole: true, adminUsers: true },
    {
      roles: ["USER", "OWNER"],
      adminConsole: true,
      adminUsers: true,
      adminActions: "true",
    },
    {
      roles: ["USER", "DEV"],
      adminConsole: true,
      adminUsers: true,
      adminActions: true,
    },
    {
      roles: ["USER", "MODERATOR"],
      adminConsole: true,
      adminUsers: true,
      adminActions: true,
    },
    {
      roles: ["OWNER"],
      adminConsole: true,
      adminUsers: true,
      adminActions: true,
    },
    {
      roles: ["USER", "OWNER", "UNKNOWN"],
      adminConsole: true,
      adminUsers: true,
      adminActions: true,
    },
    {
      roles: ["USER", "OWNER"],
      adminConsole: false,
      adminUsers: true,
      adminActions: true,
    },
  ])(
    "fails closed without explicit server permission: %j",
    async (permissions) => {
      const f = fixture();
      try {
        f.permissions.value = permissions;
        expect(f.action.allowed.value).toBe(false);
        f.action.prepare(false);
        await f.action.confirm();
        expect(f.submit).not.toHaveBeenCalled();
      } finally {
        f.scope.stop();
      }
    },
  );
  it.each([
    null,
    { ...member, accountId: 0 },
    { ...member, accountId: 1.5 },
    { ...member, enabled: "true" },
    { ...member, email: "owner@example.org" },
    { ...member, roles: ["OWNER"] },
    { ...member, roles: ["USER", "UNKNOWN"] },
  ])("rejects malformed or own targets: %j", async (target) => {
    const f = fixture();
    try {
      f.target.value = target;
      expect(f.action.allowed.value).toBe(false);
      f.action.prepare(false);
      await f.action.confirm();
      expect(f.submit).not.toHaveBeenCalled();
    } finally {
      f.scope.stop();
    }
  });
  it("allows an admin's ordinary target but not an elevated target", async () => {
    const f = fixture();
    try {
      f.permissions.value = {
        roles: ["USER", "ADMIN"],
        adminConsole: true,
        adminUsers: true,
        adminActions: true,
      };
      expect(f.action.allowed.value).toBe(true);
      f.target.value = { ...member, roles: ["USER", "DEV"] };
      expect(f.action.allowed.value).toBe(false);
      f.action.prepare(false);
      await f.action.confirm();
      expect(f.submit).not.toHaveBeenCalled();
    } finally {
      f.scope.stop();
    }
  });
  it("does not dispatch twice while saving", async () => {
    const f = fixture();
    try {
      const wait = deferred();
      f.submit.mockReturnValue(wait.promise);
      f.action.prepare(false);
      const pending = f.action.confirm();
      await f.action.confirm();
      f.action.prepare(false);
      expect(f.submit).toHaveBeenCalledOnce();
      wait.resolve({ outcome: "COMPLETE" });
      await pending;
      expect(f.action.status.value).toBe("complete");
    } finally {
      f.scope.stop();
    }
  });
  it.each([
    null,
    {},
    { outcome: "UNKNOWN" },
    { outcome: "SUCCESS" },
    { outcome: "PENDING" },
  ])("unconfirmed results stay pending without replay: %j", async (result) => {
    const f = fixture();
    try {
      f.submit.mockResolvedValue(result);
      f.action.prepare(false);
      await f.action.confirm();
      expect(f.action.status.value).toBe("pending");
      f.action.cancel();
      f.action.prepare(false);
      await f.action.confirm();
      expect(f.submit).toHaveBeenCalledOnce();
      expect(f.action.status.value).toBe("pending");
    } finally {
      f.scope.stop();
    }
  });
  it("a transport failure may have changed state and never automatically retries", async () => {
    const f = fixture();
    try {
      f.submit.mockRejectedValue(new Error("synthetic provider token detail"));
      f.action.prepare(false);
      await f.action.confirm();
      expect(f.action.status.value).toBe("pending");
      await f.action.confirm();
      expect(f.submit).toHaveBeenCalledOnce();
    } finally {
      f.scope.stop();
    }
  });
  it.each([
    ["BUSY", "busy"],
    ["CONFIRMED_FAILURE", "failed"],
  ])("keeps %s distinct from completion", async (outcome, status) => {
    const f = fixture();
    try {
      f.submit.mockResolvedValue({ outcome });
      f.action.prepare(false);
      await f.action.confirm();
      expect(f.action.status.value).toBe(status);
      expect(f.submit).toHaveBeenCalledOnce();
    } finally {
      f.scope.stop();
    }
  });
  it.each([
    "logout",
    "account",
    "revision",
    "permissions",
    "offline",
    "target",
  ])("discards late completion on %s", async (change) => {
    const f = fixture();
    try {
      const wait = deferred();
      f.submit.mockReturnValue(wait.promise);
      f.action.prepare(false);
      const pending = f.action.confirm();
      if (change === "logout") f.state.value = "signedOut";
      if (change === "account") f.email.value = "replacement@example.org";
      if (change === "revision") f.revision.value++;
      if (change === "permissions") f.permissions.value = null;
      if (change === "offline") f.offline.value = true;
      if (change === "target") f.target.value = { ...member, accountId: 9 };
      wait.resolve({ outcome: "COMPLETE" });
      await pending;
      expect(f.action.status.value).toBe("idle");
      expect(f.submit).toHaveBeenCalledOnce();
    } finally {
      f.scope.stop();
    }
  });
  it("rechecks target state and permissions after confirmation opened", async () => {
    const f = fixture();
    try {
      f.action.prepare(false);
      f.target.value = { ...member, enabled: false };
      await f.action.confirm();
      f.target.value = { ...member };
      f.action.prepare(false);
      f.permissions.value = null;
      await f.action.confirm();
      expect(f.submit).not.toHaveBeenCalled();
    } finally {
      f.scope.stop();
    }
  });
});

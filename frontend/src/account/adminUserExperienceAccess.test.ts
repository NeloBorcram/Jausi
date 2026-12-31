import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref, type EffectScope } from "vue";
import { createAdminUserExperienceAccess } from "./adminUserExperienceAccess";
import type { ExperienceFlagKey } from "./experienceFlags";
import type { Session } from "./useSession";

const grant = {
  roles: ["USER", "OWNER"],
  adminConsole: true,
  adminUsers: true,
  adminExperienceFlags: true,
  adminExperienceTargets: true,
};
const account = {
  accountId: 8,
  email: "member@example.org",
  roles: ["USER"],
  enabled: true,
};
const selected = {
  key: "starter-catalog",
  audience: "SELECTED",
  revision: 4,
  enabledAt: null,
  targetIds: [9, 2],
};
const all = {
  key: "pantry-quick-start",
  audience: "ALL",
  revision: 7,
  enabledAt: null,
};
const betaFlag = {
  key: "preference-wizard",
  audience: "BETA",
  revision: 3,
  enabledAt: null,
};
const scopes: EffectScope[] = [];

function fixture() {
  const scope = effectScope();
  scopes.push(scope);
  const permissions = ref<unknown>({ ...grant });
  const target = ref<unknown>({ ...account });
  const revision = ref(0);
  const offline = ref(false);
  const state = ref<Session["state"]["value"]>("signedIn");
  const email = ref<string | null>("owner@example.org");
  const api = {
    loadFlags: vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue([selected, all, betaFlag]),
    loadBeta: vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue({ revision: 15, targetIds: [20, 2] }),
    saveBeta:
      vi.fn<
        (body: {
          revision: number;
          targetIds: number[];
          sendNotification?: boolean;
        }) => Promise<unknown>
      >(),
    saveFlag:
      vi.fn<
        (
          key: ExperienceFlagKey,
          body: { audience: "SELECTED"; revision: number; targetIds: number[] },
        ) => Promise<unknown>
      >(),
  };

  const action = scope.run(() =>
    createAdminUserExperienceAccess(
      { state, email },
      permissions,
      target,
      api,
      revision,
      offline,
    ),
  )!;
  return {
    api,
    permissions,
    target,
    revision,
    offline,
    state,
    email,
    action,
  };
}

afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop());
});

describe("per-account targeted experience management", () => {
  it("continues showing known account grants with a future server flag", async () => {
    const f = fixture();
    f.api.loadFlags.mockResolvedValue([
      selected,
      { ...all, key: "future-feature" },
    ]);
    await f.action.refresh();
    expect(f.action.status.value).toBe("ready");
    expect(f.action.selectedFlags.value).toEqual([
      { key: "starter-catalog", member: false },
    ]);
    expect(f.api.saveFlag).not.toHaveBeenCalled();
  });

  it.each(["OWNER", "ADMIN"])(
    "loads only verified user membership on explicit refresh for %s",
    async (role) => {
      const f = fixture();
      f.permissions.value = { ...grant, roles: ["USER", role] };
      expect(f.action.allowed.value).toBe(true);
      expect(f.action.betaMember.value).toBeNull();
      expect(f.action.selectedFlags.value).toEqual([]);
      await f.action.setBeta(true);
      await f.action.setSelected("starter-catalog", true);
      expect(f.api.loadFlags).not.toHaveBeenCalled();
      expect(f.api.loadBeta).not.toHaveBeenCalled();
      expect(f.api.saveBeta).not.toHaveBeenCalled();
      expect(f.api.saveFlag).not.toHaveBeenCalled();
      await f.action.refresh();
      expect(f.action.status.value).toBe("ready");
      expect(f.action.betaMember.value).toBe(false);
      expect(f.action.selectedFlags.value).toEqual([
        { key: "starter-catalog", member: false },
      ]);
      expect(f.api.loadFlags).toHaveBeenCalledTimes(1);
      expect(f.api.loadBeta).toHaveBeenCalledTimes(1);
      expect(f.api.saveBeta).not.toHaveBeenCalled();
      expect(f.api.saveFlag).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    {},
    { ...grant, roles: ["USER", "DEV"] },
    { ...grant, roles: ["USER", "MODERATOR"] },
    { ...grant, roles: ["OWNER"] },
    { ...grant, roles: ["USER", "BETA_TESTER", "ADMIN"] },
    { ...grant, adminConsole: "true" },
    { ...grant, adminUsers: false },
    { ...grant, adminExperienceFlags: false },
    { ...grant, adminExperienceTargets: "true" },
    { ...grant, adminExperienceTargets: undefined },
  ])(
    "rejects unverified and non-targeted permissions: %j",
    async (permissions) => {
      const f = fixture();
      f.permissions.value = permissions;
      expect(f.action.allowed.value).toBe(false);
      await f.action.refresh();
      await f.action.setBeta(true);
      await f.action.setSelected("starter-catalog", true);
      expect(f.api.loadFlags).not.toHaveBeenCalled();
      expect(f.api.loadBeta).not.toHaveBeenCalled();
      expect(f.api.saveBeta).not.toHaveBeenCalled();
      expect(f.api.saveFlag).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    {},
    { ...account, accountId: "8" },
    { ...account, accountId: -1 },
    { ...account, accountId: Number.MAX_SAFE_INTEGER + 1 },
    { ...account, email: "" },
    { ...account, roles: ["BETA_TESTER"] },
    { ...account, enabled: "true" },
  ])("does not use a malformed directory target: %j", async (target) => {
    const f = fixture();
    f.target.value = target;
    expect(f.action.allowed.value).toBe(false);
    await f.action.refresh();
    await f.action.setBeta(true);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.loadFlags).not.toHaveBeenCalled();
    expect(f.api.loadBeta).not.toHaveBeenCalled();
    expect(f.api.saveBeta).not.toHaveBeenCalled();
    expect(f.api.saveFlag).not.toHaveBeenCalled();
  });

  it.each(["offline", "signedOut", "unknown", "missingActor"] as const)(
    "does not request unverified memberships when %s",
    async (mode) => {
      const f = fixture();
      if (mode === "offline") f.offline.value = true;
      else if (mode === "missingActor") f.email.value = null;
      else f.state.value = mode;
      expect(f.action.allowed.value).toBe(false);
      await f.action.refresh();
      await f.action.setBeta(true);
      await f.action.setSelected("starter-catalog", true);
      expect(f.api.loadFlags).not.toHaveBeenCalled();
      expect(f.api.loadBeta).not.toHaveBeenCalled();
      expect(f.api.saveBeta).not.toHaveBeenCalled();
      expect(f.api.saveFlag).not.toHaveBeenCalled();
    },
  );

  it("adds and removes only the chosen beta member with canonical revisioned targets", async () => {
    const f = fixture();
    await f.action.refresh();
    f.api.saveBeta.mockResolvedValueOnce({
      revision: 16,
      targetIds: [2, 8, 20],
    });
    await f.action.setBeta(true);
    expect(f.api.saveBeta).toHaveBeenNthCalledWith(1, {
      revision: 15,
      targetIds: [2, 8, 20],
    });
    expect(f.action.betaMember.value).toBe(true);
    expect(f.action.status.value).toBe("ready");
    await f.action.setBeta(true);
    expect(f.api.saveBeta).toHaveBeenCalledTimes(1);

    f.api.saveBeta.mockResolvedValueOnce({ revision: 17, targetIds: [2, 20] });
    await f.action.setBeta(false);
    expect(f.api.saveBeta).toHaveBeenNthCalledWith(2, {
      revision: 16,
      targetIds: [2, 20],
    });
    expect(f.action.betaMember.value).toBe(false);
    expect(f.action.selectedFlags.value).toEqual([
      { key: "starter-catalog", member: false },
    ]);
    expect(f.api.saveFlag).not.toHaveBeenCalled();
  });

  it("adds/removes selected membership without switching another audience or clearing other accounts", async () => {
    const f = fixture();
    await f.action.refresh();
    await f.action.setSelected("pantry-quick-start", true);
    await f.action.setSelected("preference-wizard", true);
    await f.action.setSelected("starter-variants", true);
    expect(f.api.saveFlag).not.toHaveBeenCalled();

    f.api.saveFlag.mockResolvedValueOnce({
      ...selected,
      revision: 5,
      targetIds: [2, 8, 9],
    });
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveFlag).toHaveBeenNthCalledWith(1, "starter-catalog", {
      audience: "SELECTED",
      revision: 4,
      targetIds: [2, 8, 9],
    });
    expect(f.action.selectedFlags.value).toEqual([
      { key: "starter-catalog", member: true },
    ]);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveFlag).toHaveBeenCalledTimes(1);

    f.api.saveFlag.mockResolvedValueOnce({
      ...selected,
      revision: 6,
      targetIds: [9, 2],
    });
    await f.action.setSelected("starter-catalog", false);
    expect(f.api.saveFlag).toHaveBeenNthCalledWith(2, "starter-catalog", {
      audience: "SELECTED",
      revision: 5,
      targetIds: [2, 9],
    });
    expect(f.action.selectedFlags.value).toEqual([
      { key: "starter-catalog", member: false },
    ]);
    expect(f.action.betaMember.value).toBe(false);
    expect(f.api.saveBeta).not.toHaveBeenCalled();
  });

  it.each(
    [
      null,
      [{ ...selected, targetIds: undefined }],
      [{ ...selected, targetIds: [8, 8] }],
      [{ key: "UNRECOGNIZED", audience: "NONE", enabledAt: null, revision: 0 }],
    ].map((flags) => ({ flags })),
  )("fails closed for malformed flag responses: %j", async ({ flags }) => {
    const f = fixture();
    f.api.loadFlags.mockResolvedValue(flags);
    await f.action.refresh();
    expect(f.action.status.value).toBe("error");
    expect(f.action.betaMember.value).toBeNull();
    expect(f.action.selectedFlags.value).toEqual([]);
    await f.action.setBeta(true);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveBeta).not.toHaveBeenCalled();
    expect(f.api.saveFlag).not.toHaveBeenCalled();
  });

  it("fails closed for malformed beta roster responses even when flags are valid", async () => {
    const f = fixture();
    f.api.loadBeta.mockResolvedValue({ revision: 0, targetIds: [8, 8] });
    await f.action.refresh();
    expect(f.action.status.value).toBe("error");
    expect(f.action.betaMember.value).toBeNull();
    expect(f.action.selectedFlags.value).toEqual([]);
    await f.action.setBeta(true);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveBeta).not.toHaveBeenCalled();
    expect(f.api.saveFlag).not.toHaveBeenCalled();
  });

  it("does not write a full audience or an exhausted safe revision", async () => {
    const f = fixture();
    f.api.loadBeta.mockResolvedValue({
      revision: 5,
      targetIds: Array.from({ length: 100 }, (_, i) => i + 100),
    });
    f.api.loadFlags.mockResolvedValue([
      { ...selected, revision: Number.MAX_SAFE_INTEGER },
    ]);
    await f.action.refresh();
    await f.action.setBeta(true);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveBeta).not.toHaveBeenCalled();
    expect(f.api.saveFlag).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { revision: 15, targetIds: [2, 8, 20] },
    { revision: 16, targetIds: [8] },
  ])(
    "requires fresh read after an unconfirmed beta mutation: %j",
    async (response) => {
      const f = fixture();
      await f.action.refresh();
      f.api.saveBeta.mockResolvedValue(response);
      await f.action.setBeta(true);
      expect(f.action.status.value).toBe("error");
      expect(f.action.betaMember.value).toBeNull();
      expect(f.action.selectedFlags.value).toEqual([]);
      await f.action.setBeta(true);
      await f.action.setSelected("starter-catalog", true);
      expect(f.api.saveBeta).toHaveBeenCalledTimes(1);
      expect(f.api.saveFlag).not.toHaveBeenCalled();
    },
  );

  it.each([
    { ...selected, revision: 5, targetIds: [2, 9] },
    { ...selected, revision: 5, key: "starter-variants", targetIds: [2, 8, 9] },
    { ...selected, revision: 5, audience: "ALL", targetIds: undefined },
  ])(
    "rejects a selected response that cannot confirm the exact revisioned update: %j",
    async (response) => {
      const f = fixture();
      await f.action.refresh();
      f.api.saveFlag.mockResolvedValue(response);
      await f.action.setSelected("starter-catalog", true);
      expect(f.action.status.value).toBe("error");
      expect(f.action.betaMember.value).toBeNull();
      expect(f.action.selectedFlags.value).toEqual([]);
      await f.action.setSelected("starter-catalog", true);
      expect(f.api.saveFlag).toHaveBeenCalledTimes(1);
    },
  );

  it("clears every snapshot after conflict and requires explicit refresh before retry", async () => {
    const f = fixture();
    await f.action.refresh();
    f.api.saveFlag.mockRejectedValue(new Error("Conflict"));
    await f.action.setSelected("starter-catalog", true);
    expect(f.action.status.value).toBe("error");
    expect(f.action.betaMember.value).toBeNull();
    expect(f.action.selectedFlags.value).toEqual([]);
    await f.action.setBeta(true);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveBeta).not.toHaveBeenCalled();
    expect(f.api.saveFlag).toHaveBeenCalledTimes(1);
    f.api.loadFlags.mockResolvedValue([
      { ...selected, revision: 9, targetIds: [1, 2, 9] },
    ]);
    await f.action.refresh();
    f.api.saveFlag.mockResolvedValue({
      ...selected,
      revision: 10,
      targetIds: [1, 2, 8, 9],
    });
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveFlag).toHaveBeenNthCalledWith(2, "starter-catalog", {
      audience: "SELECTED",
      revision: 9,
      targetIds: [1, 2, 8, 9],
    });
  });

  it.each([
    "target",
    "session",
    "actor",
    "permissions",
    "revision",
    "offline",
  ] as const)(
    "immediately clears membership and denies unverified writes after %s changes",
    async (changed) => {
      const f = fixture();
      await f.action.refresh();
      if (changed === "target") {
        f.target.value = { ...account, accountId: 3 };
      } else if (changed === "session") {
        f.state.value = "signedOut";
      } else if (changed === "actor") {
        f.email.value = "another@example.org";
      } else if (changed === "permissions") {
        f.permissions.value = { ...grant, adminExperienceTargets: false };
      } else if (changed === "revision") {
        f.revision.value++;
      } else {
        f.offline.value = true;
      }
      expect(f.action.betaMember.value).toBeNull();
      expect(f.action.selectedFlags.value).toEqual([]);
      expect(f.action.status.value).toBe("idle");
      await f.action.setBeta(true);
      await f.action.setSelected("starter-catalog", true);
      expect(f.api.saveBeta).not.toHaveBeenCalled();
      expect(f.api.saveFlag).not.toHaveBeenCalled();
    },
  );

  it("ignores an obsolete read after target selection changes", async () => {
    const f = fixture();
    let resolve!: (value: unknown) => void;
    f.api.loadFlags.mockReturnValue(new Promise((done) => (resolve = done)));
    const pending = f.action.refresh();
    f.target.value = { ...account, accountId: 9 };
    resolve([{ ...selected, targetIds: [8] }]);
    await pending;
    expect(f.action.status.value).toBe("idle");
    expect(f.action.betaMember.value).toBeNull();
    expect(f.action.selectedFlags.value).toEqual([]);
  });

  it("prevents concurrent saves and never confirms an obsolete update", async () => {
    const f = fixture();
    await f.action.refresh();
    let resolve!: (value: unknown) => void;
    f.api.saveBeta.mockReturnValue(new Promise((done) => (resolve = done)));
    const pending = f.action.setBeta(true);
    expect(f.action.status.value).toBe("saving");
    await f.action.setBeta(true);
    await f.action.setSelected("starter-catalog", true);
    expect(f.api.saveBeta).toHaveBeenCalledTimes(1);
    expect(f.api.saveFlag).not.toHaveBeenCalled();
    f.revision.value++;
    resolve({ revision: 16, targetIds: [2, 8, 20] });
    await pending;
    expect(f.action.status.value).toBe("idle");
    expect(f.action.betaMember.value).toBeNull();
    expect(f.action.selectedFlags.value).toEqual([]);
  });
});

describe("explicit beta welcome notification", () => {
  it.each([
    { sent: 1, failed: 0, skipped: 0 },
    { sent: 0, failed: 1, skipped: 0 },
    { sent: 0, failed: 0, skipped: 1 },
  ])(
    "reports confirmed membership separately from delivery: %j",
    async (notification) => {
      const f = fixture();
      await f.action.refresh();
      f.api.saveBeta.mockResolvedValueOnce({
        revision: 16,
        targetIds: [2, 8, 20],
        notification,
      });
      await f.action.setBeta(true, true);
      expect(f.api.saveBeta).toHaveBeenCalledTimes(1);
      expect(f.api.saveBeta).toHaveBeenCalledWith({
        revision: 15,
        targetIds: [2, 8, 20],
        sendNotification: true,
      });
      expect(f.action.betaMember.value).toBe(true);
      expect(f.action.status.value).toBe("ready");
      expect(f.action.notificationOutcome.value).toEqual(notification);
      await f.action.setBeta(true, true);
      expect(f.api.saveBeta).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    undefined,
    null,
    {},
    { sent: 2, failed: 0, skipped: 0 },
    { sent: "1", failed: 0, skipped: 0 },
  ])(
    "does not claim delivery on missing or malformed metadata: %j",
    async (notification) => {
      const f = fixture();
      await f.action.refresh();
      f.api.saveBeta.mockResolvedValueOnce({
        revision: 16,
        targetIds: [2, 8, 20],
        notification,
      });
      await f.action.setBeta(true, true);
      expect(f.action.betaMember.value).toBe(true);
      expect(f.action.status.value).toBe("ready");
      expect(f.action.notificationOutcome.value).toBe("unconfirmed");
    },
  );

  it("uses no notification field on opt-out or removal even if true was passed", async () => {
    const f = fixture();
    await f.action.refresh();
    f.api.saveBeta.mockResolvedValueOnce({
      revision: 16,
      targetIds: [2, 8, 20],
    });
    await f.action.setBeta(true, false);
    expect(f.api.saveBeta).toHaveBeenNthCalledWith(1, {
      revision: 15,
      targetIds: [2, 8, 20],
    });
    expect(f.action.notificationOutcome.value).toBeNull();

    f.api.saveBeta.mockResolvedValueOnce({ revision: 17, targetIds: [2, 20] });
    await f.action.setBeta(false, true);
    expect(f.api.saveBeta).toHaveBeenNthCalledWith(2, {
      revision: 16,
      targetIds: [2, 20],
    });
    expect(f.action.betaMember.value).toBe(false);
    expect(f.action.notificationOutcome.value).toBeNull();
  });

  it.each(["target", "offline", "permission", "session"] as const)(
    "discards late notification results after %s invalidates the scope",
    async (changed) => {
      const f = fixture();
      await f.action.refresh();
      let resolve!: (value: unknown) => void;
      f.api.saveBeta.mockReturnValueOnce(
        new Promise((done) => (resolve = done)),
      );
      const pending = f.action.setBeta(true, true);
      if (changed === "target") f.target.value = { ...account, accountId: 9 };
      else if (changed === "offline") f.offline.value = true;
      else if (changed === "permission")
        f.permissions.value = { ...grant, adminExperienceTargets: false };
      else f.revision.value++;
      resolve({
        revision: 16,
        targetIds: [2, 8, 20],
        notification: { sent: 1, failed: 0, skipped: 0 },
      });
      await pending;
      expect(f.action.betaMember.value).toBeNull();
      expect(f.action.notificationOutcome.value).toBeNull();
      await f.action.setBeta(true, true);
      expect(f.api.saveBeta).toHaveBeenCalledTimes(1);
    },
  );

  it("clears notification status on refresh", async () => {
    const f = fixture();
    await f.action.refresh();
    f.api.saveBeta.mockResolvedValueOnce({
      revision: 16,
      targetIds: [2, 8, 20],
      notification: { sent: 1, failed: 0, skipped: 0 },
    });
    await f.action.setBeta(true, true);
    expect(f.action.notificationOutcome.value).toEqual({
      sent: 1,
      failed: 0,
      skipped: 0,
    });
    await f.action.refresh();
    expect(f.action.notificationOutcome.value).toBeNull();
  });
});

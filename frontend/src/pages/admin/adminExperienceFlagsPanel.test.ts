import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  nextTick,
  proxyRefs,
  ref,
  ssrContextKey,
  type Ref,
  type SetupContext,
} from "vue";
import { createI18n } from "vue-i18n";
import { isOffline, request, type ApiResult } from "../../api/client";
import { sessionRevision } from "../../account/useSession";
import type { ExperienceFlag } from "../../account/experienceFlags";
import AdminExperienceFlagsPanel from "./AdminExperienceFlagsPanel.vue";

vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  request: vi.fn(),
}));
vi.mock("../../account/useAdminAccess", async (original) => ({
  ...(await original<typeof import("../../account/useAdminAccess")>()),
  useAdminAccess: () => access,
}));

const api = vi.mocked(request);
const access = { allowed: ref(true), permissions: ref<unknown>(null) };
const OWNER = { adminConsole: true, roles: ["USER", "OWNER"] };
const GRANT = { ...OWNER, adminExperienceFlags: true };
const NONE: ExperienceFlag = {
  key: "preference-wizard",
  audience: "NONE",
  revision: 3,
  enabledAt: null,
};
const NEW: ExperienceFlag = {
  ...NONE,
  audience: "NEW",
  revision: 4,
  enabledAt: "2026-12-24T12:00:00Z",
};
const ALL: ExperienceFlag = { ...NONE, audience: "ALL", revision: 5 };
const ok = (data: unknown) => ({ ok: true, data }) as never;
const conflict = {
  ok: false,
  kind: "error",
  status: 409,
  error: { code: "CONFLICT", fields: [] },
} as never;

/** Mount the actual SFC setup in a component scope. Vitest compiles its template
 * for SSR, so render that template with the same live setup bindings. No DOM/browser
 * is simulated; the controls exercise the component's real model and handlers. */
const { createApp } = createRenderer<object, object>({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert: () => {},
  remove: () => {},
  patchProp: () => {},
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
});
type Bindings = {
  choices: Ref<Partial<Record<string, ExperienceFlag["audience"]>>>;
  save: (key: string) => Promise<void>;
  refresh: () => Promise<void>;
  targetDrafts: Ref<Partial<Record<string, number[]>>>;
  betaDraft: Ref<number[]>;
  betaNotification: Ref<boolean>;
  notificationOutcome: Ref<
    null | "unconfirmed" | { sent: number; failed: number; skipped: number }
  >;
  saveBeta: () => Promise<void>;
  rows: Ref<ExperienceFlag[]>;
  status: Ref<string>;
};
const panel = AdminExperienceFlagsPanel as unknown as {
  setup: (props: unknown, context: SetupContext) => Bindings;
  ssrRender: (
    context: unknown,
    push: (chunk: string) => void,
    parent: unknown,
    attrs: object,
    props: object,
    setup: object,
  ) => void;
};
let bindings: Bindings;
let unmount: (() => void) | undefined;
function mount() {
  const app = createApp(
    defineComponent({
      setup(props, context) {
        bindings = panel.setup(props, context);
        return () => null;
      },
    }),
  ).use(createI18n({ legacy: false, locale: "en" }));
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.mount({});
  unmount = () => app.unmount();
}
function text(): string {
  let result = "";
  panel.ssrRender(
    {},
    (chunk) => (result += chunk),
    null,
    {},
    {},
    proxyRefs(bindings),
  );
  return result;
}
function elements(tag: string): string[] {
  return text().match(new RegExp(`<${tag}\\b[^>]*>`, "g")) ?? [];
}
function button(label: string): string {
  const node = text().match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
  expect(node, label).toBeDefined();
  return node!;
}
function click(label: "Apply" | "Refresh") {
  expect(button(label)).not.toContain("disabled");
  void (label === "Apply"
    ? bindings.save("preference-wizard")
    : bindings.refresh());
}
function choose(audience: ExperienceFlag["audience"]) {
  expect(elements("select")[0]).not.toContain("disabled");
  expect(text()).toContain(`value="${audience}"`);
  bindings.choices.value["preference-wizard"] = audience;
}
async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function deferred<T>() {
  let resolve!: (result: ApiResult<T>) => void;
  const promise = new Promise<ApiResult<T>>((done) => (resolve = done));
  return { promise, resolve };
}

beforeEach(() => {
  access.allowed.value = true;
  access.permissions.value = GRANT;
  isOffline.value = false;
  api.mockReset();
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  isOffline.value = false;
});

describe("runtime experience flags panel", () => {
  it.each([
    OWNER,
    { ...OWNER, adminExperienceFlags: false },
    { ...OWNER, adminExperienceFlags: "true" },
    {
      adminConsole: true,
      roles: ["USER", "ADMIN"],
      adminExperienceFlags: false,
    },
  ])(
    "explains why controls are unavailable without an explicit valid grant (%j)",
    async (permission) => {
      access.permissions.value = permission;
      mount();
      await settle();
      expect(elements("section")).toHaveLength(1);
      expect(text()).toContain("User experience");
      expect(text()).toContain(
        "Feature controls are not available in this environment.",
      );
      expect(elements("select")).toHaveLength(0);
      expect(elements("button")).toHaveLength(0);
      await bindings.refresh();
      await bindings.save("preference-wizard");
      await bindings.saveBeta();
      expect(api).not.toHaveBeenCalled();
    },
  );

  it.each([
    { ...GRANT, roles: ["USER", "MODERATOR"] },
    { ...GRANT, roles: ["USER", "DEV"] },
    { ...GRANT, roles: ["USER"] },
    { ...GRANT, roles: ["OWNER"] },
    { ...GRANT, adminConsole: false },
  ])(
    "never exposes or requests settings to another role or invalid admin grant (%j)",
    async (permission) => {
      access.permissions.value = permission;
      mount();
      await settle();
      expect(elements("section")).toHaveLength(0);
      expect(api).not.toHaveBeenCalled();
    },
  );

  it("keeps known controls usable after a newer server adds a flag", async () => {
    api.mockResolvedValueOnce(ok([NONE, { ...NONE, key: "future-feature" }]));
    mount();
    await settle();
    expect(bindings.rows.value).toEqual([NONE]);
    expect(elements("select")).toHaveLength(1);
    expect(text()).not.toContain("future-feature");
    expect(text()).not.toContain("Change not confirmed");
    choose("NEW");
    api.mockResolvedValueOnce(ok(NEW));
    await bindings.save("preference-wizard");
    expect(bindings.rows.value).toEqual([NEW]);
  });

  it("loads only the approved controls and applies NEW with the displayed revision", async () => {
    api.mockResolvedValueOnce(ok([NONE]));
    mount();
    await settle();
    expect(api).toHaveBeenCalledExactlyOnceWith(
      "get",
      "/admin/experience-flags",
    );
    expect(text()).toContain("Cooking preference wizard");
    expect(text()).toContain("Current: Nobody");
    expect(button("Apply")).toContain("disabled");
    await bindings.save("preference-wizard");
    expect(api).toHaveBeenCalledTimes(1);

    choose("NEW");
    await settle();
    const result = deferred<ExperienceFlag>();
    api.mockReturnValueOnce(result.promise as never);
    click("Apply");
    await settle();
    expect(api).toHaveBeenLastCalledWith(
      "patch",
      "/admin/experience-flags/{key}",
      {
        params: { key: "preference-wizard" },
        body: { audience: "NEW", revision: 3 },
      },
    );
    expect(text()).toContain("Saving");
    expect(button("Apply")).toContain("disabled");
    await bindings.save("preference-wizard");
    expect(api).toHaveBeenCalledTimes(2);
    result.resolve({ ok: true, data: NEW });
    await settle();
    expect(text()).toContain("Saved");
    expect(text()).toContain("Current: New accounts since activation");
    expect(text()).toContain("UTC");
    expect(button("Apply")).toContain("disabled");
  });

  it.each([
    conflict,
    ok({ ...NEW, revision: 3 }),
    ok({ ...ALL, revision: 4 }),
    ok({ ...NEW, enabledAt: null }),
    ok({ ...NEW, key: "starter-catalog" }),
  ])(
    "does not claim a rejected or invalid update and can refresh (%j)",
    async (answer) => {
      api.mockResolvedValueOnce(ok([NONE]));
      mount();
      await settle();
      choose("NEW");
      await settle();
      api.mockResolvedValueOnce(answer);
      click("Apply");
      await settle();
      expect(text()).toContain("Change not confirmed. Please refresh.");
      expect(text()).not.toContain("Saved");
      expect(elements("select")).toHaveLength(0);
      api.mockResolvedValueOnce(ok([ALL]));
      click("Refresh");
      await settle();
      expect(api).toHaveBeenLastCalledWith("get", "/admin/experience-flags");
      expect(text()).toContain("Current: All users");
      expect(text()).not.toContain("Change not confirmed");
    },
  );

  it("handles failed requests without retaining stale controls", async () => {
    api.mockResolvedValueOnce(ok([NONE]));
    mount();
    await settle();
    choose("NEW");
    await settle();
    api.mockRejectedValueOnce(new Error("request failed"));
    click("Apply");
    await settle();
    expect(text()).toContain("Change not confirmed");
    api.mockRejectedValueOnce(new Error("refresh failed"));
    click("Refresh");
    await settle();
    expect(text()).toContain("Change not confirmed");
    expect(elements("select")).toHaveLength(0);
  });

  it("keeps controls discoverable after an initial request failure", async () => {
    api.mockRejectedValueOnce(new Error("initial load failed"));
    mount();
    await settle();
    expect(elements("section")).toHaveLength(1);
    expect(text()).toContain("User experience");
    expect(text()).toContain("Change not confirmed. Please refresh.");
    expect(elements("select")).toHaveLength(0);
    api.mockResolvedValueOnce(ok([NONE]));
    click("Refresh");
    await settle();
    expect(text()).toContain("Cooking preference wizard");
    expect(text()).not.toContain("Change not confirmed");
    expect(elements("select")).toHaveLength(1);
  });

  it("explains an initially empty registry without exposing edit controls", async () => {
    api.mockResolvedValueOnce(ok([]));
    mount();
    await settle();
    expect(elements("section")).toHaveLength(1);
    expect(text()).toContain("User experience");
    expect(text()).toContain(
      "Feature controls are not available in this environment.",
    );
    expect(elements("select")).toHaveLength(0);
    await bindings.save("preference-wizard");
    await bindings.saveBeta();
    expect(api).toHaveBeenCalledExactlyOnceWith(
      "get",
      "/admin/experience-flags",
    );
  });

  it("rejects malformed control lists and explains a now-empty registry", async () => {
    api.mockResolvedValueOnce(ok([NONE]));
    mount();
    await settle();
    api.mockResolvedValueOnce(ok([{ ...NONE, key: "admin-console" }]));
    click("Refresh");
    await settle();
    expect(text()).toContain("Change not confirmed");
    expect(elements("select")).toHaveLength(0);
    api.mockResolvedValueOnce(ok([]));
    click("Refresh");
    await settle();
    expect(elements("section")).toHaveLength(1);
    expect(text()).toContain(
      "Feature controls are not available in this environment.",
    );
    expect(elements("select")).toHaveLength(0);
  });

  it("clears stale controls on management grant revocation while keeping the owner explanation", async () => {
    api.mockResolvedValueOnce(ok([NONE]));
    mount();
    await settle();
    choose("NEW");
    await settle();
    access.permissions.value = OWNER;
    await settle();
    expect(elements("section")).toHaveLength(1);
    expect(text()).toContain(
      "Feature controls are not available in this environment.",
    );
    expect(elements("select")).toHaveLength(0);
    expect(elements("button")).toHaveLength(0);
    await bindings.save("preference-wizard");
    await bindings.saveBeta();
    expect(api).toHaveBeenCalledExactlyOnceWith(
      "get",
      "/admin/experience-flags",
    );
  });

  it("clears controls and ignores a delayed save when the session loses permission", async () => {
    api.mockResolvedValueOnce(ok([NONE]));
    mount();
    await settle();
    choose("NEW");
    await settle();
    const result = deferred<ExperienceFlag>();
    api.mockReturnValueOnce(result.promise as never);
    click("Apply");
    access.permissions.value = null;
    access.allowed.value = false;
    sessionRevision.value++;
    result.resolve({ ok: true, data: NEW });
    await settle();
    expect(elements("section")).toHaveLength(0);
    expect(api).toHaveBeenCalledTimes(2);
    expect(text()).not.toContain("Saved");
  });

  it("ignores a prior-session load and starts a fresh load for the current grant", async () => {
    const old = deferred<ExperienceFlag[]>();
    api.mockReturnValueOnce(old.promise as never);
    mount();
    access.permissions.value = null;
    access.allowed.value = false;
    sessionRevision.value++;
    old.resolve({ ok: true, data: [NEW] });
    await settle();
    expect(elements("section")).toHaveLength(0);
    api.mockResolvedValueOnce(ok([ALL]));
    access.permissions.value = GRANT;
    access.allowed.value = true;
    await settle();
    expect(text()).toContain("Current: All users");
    expect(text()).not.toContain("New accounts from");
    isOffline.value = true;
    await settle();
    expect(elements("section")).toHaveLength(0);
  });
});

it("keeps other rows and drafts after an explicit revision-bound save", async () => {
  const other = { ...NONE, key: "starter-variants", revision: 8 };
  api.mockResolvedValueOnce(ok([NONE, other]));
  mount();
  await settle();
  expect(elements("select")).toHaveLength(2);
  bindings.choices.value["preference-wizard"] = "NEW";
  bindings.choices.value["starter-variants"] = "ALL";
  api.mockResolvedValueOnce(ok({ ...other, audience: "ALL", revision: 9 }));
  await bindings.save("starter-variants");
  await settle();
  expect(api).toHaveBeenLastCalledWith(
    "patch",
    "/admin/experience-flags/{key}",
    {
      params: { key: "starter-variants" },
      body: { audience: "ALL", revision: 8 },
    },
  );
  expect(elements("select")).toHaveLength(2);
  expect(bindings.choices.value["preference-wizard"]).toBe("NEW");
  expect(text()).toContain("Vegetarian and vegan variants");
  expect(text()).toContain("Current: All users");
});

describe("targeted experience controls", () => {
  const TARGET_GRANT = {
    ...GRANT,
    adminUsers: true,
    adminExperienceTargets: true,
  };
  const STARTER = { ...NONE, key: "starter-catalog" };
  const SELECTED = {
    ...STARTER,
    audience: "SELECTED",
    enabledAt: "2026-12-26T12:00:00Z",
    targetIds: [12, 18],
  };

  function mockTargetLoad(flags: unknown[], targetIds: number[] = [12]) {
    api.mockImplementation(async (method, path) => {
      const endpoint = String(path);
      if (method === "get" && endpoint === "/admin/experience-flags")
        return ok(flags);
      if (method === "get" && endpoint === "/admin/experience-beta")
        return ok({ revision: 6, targetIds });
      return conflict;
    });
  }

  it("does not expose targeting or request beta membership when directory permission is missing", async () => {
    access.permissions.value = { ...TARGET_GRANT, adminUsers: false };
    api.mockResolvedValueOnce(ok([NONE]));
    mount();
    await settle();
    expect(api).toHaveBeenCalledExactlyOnceWith(
      "get",
      "/admin/experience-flags",
    );
    expect(text()).not.toContain('value="SELECTED"');
    expect(text()).not.toContain('value="BETA"');
  });

  it("loads both cohorts and edits existing SELECTED membership without switching the audience", async () => {
    access.permissions.value = TARGET_GRANT;
    mockTargetLoad([SELECTED, NONE]);
    mount();
    await settle();
    expect(api).toHaveBeenCalledWith("get", "/admin/experience-flags");
    expect(api).toHaveBeenCalledWith("get", "/admin/experience-beta");
    expect(bindings.targetDrafts.value["starter-catalog"]).toEqual([12, 18]);
    expect(bindings.betaDraft.value).toEqual([12]);

    bindings.targetDrafts.value["starter-catalog"] = [19];
    bindings.choices.value["preference-wizard"] = "NEW";
    api.mockResolvedValueOnce(
      ok({ ...SELECTED, revision: SELECTED.revision + 1, targetIds: [19] }),
    );
    await bindings.save("starter-catalog");
    await settle();
    expect(api).toHaveBeenLastCalledWith(
      "patch",
      "/admin/experience-flags/{key}",
      {
        params: { key: "starter-catalog" },
        body: { audience: "SELECTED", revision: 3, targetIds: [19] },
      },
    );
    expect(bindings.choices.value["preference-wizard"]).toBe("NEW");
    expect(bindings.betaDraft.value).toEqual([12]);
    expect(bindings.targetDrafts.value["starter-catalog"]).toEqual([19]);
  });

  it("saves beta membership with its own revision and preserves all per-feature drafts", async () => {
    access.permissions.value = TARGET_GRANT;
    mockTargetLoad([SELECTED, NONE]);
    mount();
    await settle();

    bindings.targetDrafts.value["starter-catalog"] = [21];
    bindings.betaDraft.value = [18, 19];
    const notification = { sent: 1, failed: 0, skipped: 1 };
    api.mockResolvedValueOnce(
      ok({ revision: 7, targetIds: [18, 19], notification }),
    );
    await bindings.saveBeta();
    await settle();
    expect(api).toHaveBeenLastCalledWith("patch", "/admin/experience-beta", {
      body: { revision: 6, targetIds: [18, 19], sendNotification: true },
    });
    expect(bindings.targetDrafts.value["starter-catalog"]).toEqual([21]);
    expect(bindings.betaDraft.value).toEqual([18, 19]);
    expect(bindings.notificationOutcome.value).toEqual(notification);
  });

  it.each(["removal", "opted-out addition"] as const)(
    "sends no notification request for %s",
    async (mode) => {
      access.permissions.value = TARGET_GRANT;
      mockTargetLoad([SELECTED, NONE]);
      mount();
      await settle();
      const targetIds = mode === "removal" ? [] : [12, 19];
      bindings.betaDraft.value = targetIds;
      if (mode === "opted-out addition")
        bindings.betaNotification.value = false;
      api.mockResolvedValueOnce(ok({ revision: 7, targetIds }));
      await bindings.saveBeta();
      await settle();
      expect(api).toHaveBeenLastCalledWith("patch", "/admin/experience-beta", {
        body: { revision: 6, targetIds },
      });
      expect(bindings.notificationOutcome.value).toBeNull();
      expect(bindings.betaDraft.value).toEqual(targetIds);
    },
  );

  it("explicitly saves an empty selected cohort, not a silently widened ALL audience", async () => {
    access.permissions.value = TARGET_GRANT;
    mockTargetLoad([SELECTED]);
    mount();
    await settle();

    bindings.targetDrafts.value["starter-catalog"] = [];
    api.mockResolvedValueOnce(ok({ ...SELECTED, revision: 4, targetIds: [] }));
    await bindings.save("starter-catalog");
    await settle();
    expect(api).toHaveBeenLastCalledWith(
      "patch",
      "/admin/experience-flags/{key}",
      {
        params: { key: "starter-catalog" },
        body: { audience: "SELECTED", revision: 3, targetIds: [] },
      },
    );
  });

  it("does not accept a mismatched selected-membership acknowledgement", async () => {
    access.permissions.value = TARGET_GRANT;
    mockTargetLoad([SELECTED]);
    mount();
    await settle();

    bindings.targetDrafts.value["starter-catalog"] = [19];
    api.mockResolvedValueOnce(
      ok({ ...SELECTED, revision: 4, targetIds: [99] }),
    );
    await bindings.save("starter-catalog");
    await settle();
    expect(bindings.status.value).toBe("error");
    expect(bindings.rows.value).toEqual([]);
  });

  it("invalidates both drafts and ignores a pending beta save after a session change", async () => {
    access.permissions.value = TARGET_GRANT;
    mockTargetLoad([SELECTED]);
    mount();
    await settle();

    bindings.betaDraft.value = [19];
    const pending = deferred<{ revision: number; targetIds: number[] }>();
    api.mockReturnValueOnce(pending.promise as never);
    const saving = bindings.saveBeta();
    access.permissions.value = null;
    access.allowed.value = false;
    sessionRevision.value++;
    pending.resolve({ ok: true, data: { revision: 7, targetIds: [19] } });
    await saving;
    await settle();
    expect(bindings.targetDrafts.value).toEqual({});
    expect(bindings.betaDraft.value).toEqual([]);
    expect(bindings.rows.value).toEqual([]);
  });
});

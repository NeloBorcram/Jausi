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
    { ...OWNER, adminExperienceFlags: "true" },
    { ...GRANT, roles: ["USER", "MODERATOR"] },
    { ...GRANT, adminConsole: false },
  ])(
    "never requests settings without an explicit valid grant (%j)",
    async (permission) => {
      access.permissions.value = permission;
      mount();
      await settle();
      expect(elements("section")).toHaveLength(0);
      expect(api).not.toHaveBeenCalled();
    },
  );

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

  it("rejects malformed control lists and hides a now-empty registry", async () => {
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
    expect(elements("section")).toHaveLength(0);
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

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
import { isOffline, request, type ResponseData } from "../../api/client";
import { sessionRevision } from "../../account/useSession";
import { i18n } from "../../i18n";
import {
  builtInTheme,
  initializeTheme,
  selectedTheme,
  setTheme,
  type Theme,
  type ThemePolicy,
} from "../../theme/preferences";
import AdminThemePolicyPanel from "./AdminThemePolicyPanel.vue";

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
const ADMIN = { adminConsole: true, roles: ["USER", "ADMIN"] };
const MODERATOR = { adminConsole: true, roles: ["USER", "MODERATOR"] };
const DEFAULT: ThemePolicy = { theme: null, mode: "DEFAULT", revision: 0 };
const FORCED: ThemePolicy = { theme: "dark", mode: "ENFORCED", revision: 1 };
type AdminView = ResponseData<"/admin/theme-policy", "get">;
const view = (
  policy: ThemePolicy,
  recentChanges: AdminView["recentChanges"] = [],
): AdminView => ({ policy, recentChanges });
const ok = (data: unknown) => ({ ok: true, data }) as never;
const fail = (status: number) =>
  ({ ok: false, kind: "error", status }) as never;
const TIME = "2026-12-27T13:00:00Z";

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
  draftTheme: Ref<Theme | null>;
  draftMode: Ref<ThemePolicy["mode"]>;
  load: () => Promise<void>;
  save: () => Promise<void>;
};
// Like the other admin panel tests, execute the actual SFC setup with Vue's
// lifecycle and render the actual template with those same reactive bindings.
const panel = AdminThemePolicyPanel as unknown as {
  setup: (props: object, context: SetupContext) => Bindings;
  ssrRender: (
    context: object,
    push: (chunk: string) => void,
    parent: null,
    attrs: object,
    props: object,
    setup: object,
  ) => void;
};
let unmount: (() => void) | undefined;
function mount() {
  let bindings!: Bindings;
  const app = createApp(
    defineComponent({
      setup(_props, context) {
        bindings = panel.setup({}, context as SetupContext);
        return () => null;
      },
    }),
  ).use(i18n);
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.mount({});
  unmount = () => app.unmount();
  function text() {
    let html = "";
    panel.ssrRender(
      {},
      (chunk) => (html += chunk),
      null,
      {},
      {},
      proxyRefs(bindings),
    );
    return html;
  }
  return { bindings, text };
}
function button(html: string, label: string) {
  const node = html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
  expect(node, label).toBeDefined();
  return node!;
}
async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
beforeEach(() => {
  isOffline.value = false;
  access.allowed.value = true;
  access.permissions.value = OWNER;
  i18n.global.locale.value = "en";
  api.mockReset();
  initializeTheme();
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  isOffline.value = false;
  i18n.global.locale.value = "de";
});

describe("instance theme administration", () => {
  it("loads and previews a policy, then explicitly applies enforcement and displays audit history", async () => {
    const reply = pending<never>();
    api.mockReturnValueOnce(reply.promise);
    const { bindings, text } = mount();
    expect(text()).toContain("Loading appearance policy");
    expect(button(text(), "Reload")).toContain("disabled");
    expect(api).toHaveBeenCalledExactlyOnceWith("get", "/admin/theme-policy");
    reply.resolve(ok(view(DEFAULT)));
    await settle();
    expect(text()).toContain("Default appearance");
    expect(text()).toContain(`data-preview="${builtInTheme()}"`);
    expect(button(text(), "Apply theme")).toContain("disabled");
    await bindings.save();
    expect(api).toHaveBeenCalledOnce();

    bindings.draftMode.value = "ENFORCED";
    await settle();
    expect(bindings.draftTheme.value).toBe(builtInTheme());
    bindings.draftTheme.value = "dark";
    expect(text()).toContain('data-preview="dark"');
    expect(text()).toContain("Enforce the selected theme for everyone");
    expect(button(text(), "Apply theme")).not.toContain("disabled");
    // Preview never changes the actual appearance or invokes the API.
    setTheme("light");
    expect(selectedTheme.value).toBe("light");
    expect(api).toHaveBeenCalledOnce();

    const saved = pending<never>();
    api.mockReturnValueOnce(saved.promise);
    const saving = bindings.save();
    expect(api).toHaveBeenLastCalledWith("put", "/admin/theme-policy", {
      body: { theme: "dark", mode: "ENFORCED", revision: 0 },
    });
    expect(button(text(), "Apply theme")).toContain("disabled");
    await bindings.save();
    expect(api).toHaveBeenCalledTimes(2);
    saved.resolve(
      ok(
        view(FORCED, [{ policy: FORCED, actorAccountId: 7, changedAt: TIME }]),
      ),
    );
    await saving;
    expect(text()).toContain("Appearance policy saved.");
    expect(text()).toContain("Recent appearance changes");
    expect(text()).toContain("account 7");
    expect(text()).toContain(`datetime="${TIME}"`);
    expect(selectedTheme.value).toBe("dark");
  });

  it("blocks concurrent stale writes and reloads the administrator's current revision", async () => {
    access.permissions.value = ADMIN;
    api.mockResolvedValueOnce(ok(view(DEFAULT)));
    const { bindings, text } = mount();
    await settle();
    bindings.draftTheme.value = "contrast";
    api.mockResolvedValueOnce(fail(409));
    await bindings.save();
    expect(text()).toContain("Another administrator changed the theme");
    expect(button(text(), "Apply theme")).toContain("disabled");
    await bindings.save();
    expect(api).toHaveBeenCalledTimes(2);
    api.mockResolvedValueOnce(ok(view(FORCED)));
    await bindings.load();
    expect(bindings.draftTheme.value).toBe("dark");
    expect(bindings.draftMode.value).toBe("ENFORCED");
    bindings.draftMode.value = "DEFAULT";
    bindings.draftTheme.value = null;
    const released: ThemePolicy = { theme: null, mode: "DEFAULT", revision: 2 };
    api.mockResolvedValueOnce(
      ok(
        view(released, [
          { policy: released, actorAccountId: 8, changedAt: TIME },
        ]),
      ),
    );
    await bindings.save();
    expect(api).toHaveBeenLastCalledWith("put", "/admin/theme-policy", {
      body: { theme: null, mode: "DEFAULT", revision: 1 },
    });
    expect(text()).toContain(
      "Installation default · Allow personal choices · account 8",
    );
  });

  it.each([
    null,
    { policy: { ...DEFAULT, theme: "unknown" }, recentChanges: [] },
    { policy: DEFAULT, recentChanges: null },
    { policy: DEFAULT, recentChanges: Array(11).fill({}) },
  ])("rejects malformed administrator policy data (%j)", async (data) => {
    api.mockResolvedValueOnce(ok(data));
    const { bindings, text } = mount();
    await settle();
    expect(text()).toContain("Could not read or save the appearance policy");
    expect(text()).not.toContain("Apply theme");
    await bindings.save();
    expect(api).toHaveBeenCalledOnce();
  });

  it("ignores malformed audit rows, reports failed saves and keeps the current policy", async () => {
    api.mockResolvedValueOnce(
      ok({
        policy: DEFAULT,
        recentChanges: [
          {
            policy: { ...FORCED, mode: "invalid" },
            actorAccountId: 7,
            changedAt: TIME,
          },
          { policy: FORCED, actorAccountId: 0, changedAt: TIME },
          { policy: FORCED, actorAccountId: 8, changedAt: "invalid" },
          { policy: FORCED, actorAccountId: 9, changedAt: TIME },
        ],
      }),
    );
    const { bindings, text } = mount();
    await settle();
    expect(text()).toContain("account 9");
    expect(text()).not.toContain("account 7");
    expect(text()).not.toContain("account 8");
    bindings.draftTheme.value = "dark";
    api.mockResolvedValueOnce(fail(503));
    await bindings.save();
    expect(text()).toContain("Could not read or save the appearance policy");
    expect(selectedTheme.value).toBe(builtInTheme());
  });

  it.each([
    MODERATOR,
    { roles: ["USER"] },
    { roles: ["OWNER"] },
    { roles: "OWNER" },
    null,
  ])(
    "does not expose theme administration to insufficient role grants (%j)",
    async (grant) => {
      access.permissions.value = grant;
      const { bindings, text } = mount();
      await settle();
      expect(text()).not.toContain("Default appearance");
      await bindings.load();
      await bindings.save();
      expect(api).not.toHaveBeenCalled();
    },
  );

  it("blocks offline changes, reloads on reconnect and discards a late response after permissions change", async () => {
    api.mockResolvedValueOnce(ok(view(DEFAULT)));
    const { bindings, text } = mount();
    await settle();
    bindings.draftTheme.value = "light";
    isOffline.value = true;
    await settle();
    expect(text()).toContain("Internet connection required");
    expect(button(text(), "Reload")).toContain("disabled");
    await bindings.save();
    expect(api).toHaveBeenCalledOnce();
    const reply = pending<never>();
    api.mockReturnValueOnce(reply.promise);
    isOffline.value = false;
    await settle();
    expect(text()).toContain("Loading appearance policy");
    expect(api).toHaveBeenCalledTimes(2);
    access.allowed.value = false;
    sessionRevision.value++;
    await settle();
    reply.resolve(ok(view(FORCED)));
    await settle();
    expect(text()).not.toContain("Default appearance");
    expect(selectedTheme.value).not.toBe("dark");
    await bindings.save();
    expect(api).toHaveBeenCalledTimes(2);
  });
});

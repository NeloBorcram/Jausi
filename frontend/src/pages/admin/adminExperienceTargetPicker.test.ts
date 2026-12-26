import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  nextTick,
  proxyRefs,
  reactive,
  ref,
  ssrContextKey,
  type Ref,
  type SetupContext,
} from "vue";
import { createI18n } from "vue-i18n";
import {
  isOffline,
  request,
  type ApiResult,
  type ResponseData,
} from "../../api/client";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../../account/useSession";
import { MAX_TARGETS } from "../../account/experienceFlags";
import AdminExperienceTargetPicker from "./AdminExperienceTargetPicker.vue";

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
const GRANT = {
  adminConsole: true,
  adminUsers: true,
  adminExperienceFlags: true,
  adminExperienceTargets: true,
  roles: ["USER", "OWNER"],
};
type Directory = ResponseData<"/admin/users", "get">;
const USERS: Directory = {
  users: [
    {
      accountId: 42,
      email: "alpha@example.org",
      enabled: true,
      roles: ["USER"],
    },
    { accountId: 7, email: "beta@example.org", enabled: true, roles: ["USER"] },
  ],
  truncated: true,
};
const ok = (data: unknown) => ({ ok: true, data }) as never;

/** Exercise the real component lifecycle and render its SSR template using
 * the live setup state, as in the main experience flags panel tests. */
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
type Props = { modelValue: number[]; disabled: boolean };
type Bindings = {
  query: Ref<string>;
  rows: Ref<Directory["users"]>;
  status: Ref<string>;
  search: () => Promise<void>;
  toggle: (id: number) => void;
  remove: (id: number) => void;
};
const picker = AdminExperienceTargetPicker as unknown as {
  setup: (props: Props, context: SetupContext) => Bindings;
  ssrRender: (
    context: unknown,
    push: (chunk: string) => void,
    parent: unknown,
    attrs: object,
    props: Props,
    setup: object,
  ) => void;
};

let bindings: Bindings;
let props: Props;
let unmount: (() => void) | undefined;
const update = vi.fn<(value: number[]) => void>();
function mount(modelValue: number[] = [], disabled = false) {
  props = reactive({ modelValue, disabled });
  const app = createApp(
    defineComponent({
      setup(_props, context) {
        bindings = picker.setup(props, {
          ...context,
          emit: (event, ...args) => {
            if (event === "update:modelValue") {
              const next = args[0] as number[];
              update(next);
              props.modelValue = next;
            }
          },
        });
        return () => null;
      },
    }),
  ).use(createI18n({ legacy: false, locale: "en" }));
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.mount({});
  unmount = () => app.unmount();
}
function html() {
  let result = "";
  picker.ssrRender(
    {},
    (chunk) => (result += chunk),
    null,
    {},
    props,
    proxyRefs(bindings),
  );
  return result;
}
function buttons() {
  return html().match(/<button\b[^>]*>/g) ?? [];
}
function checkboxes() {
  return html().match(/<input\b[^>]*type="checkbox"[^>]*>/g) ?? [];
}
function deferred() {
  let resolve!: (value: ApiResult<Directory>) => void;
  const promise = new Promise<ApiResult<Directory>>((done) => (resolve = done));
  return { promise, resolve };
}
async function search(query = "example.org") {
  bindings.query.value = query;
  await bindings.search();
  await nextTick();
}

beforeEach(() => {
  resetSession();
  confirmAccount("owner@example.org", null, "1000");
  access.allowed.value = true;
  access.permissions.value = GRANT;
  isOffline.value = false;
  update.mockReset();
  api.mockReset();
  api.mockResolvedValue(ok(USERS));
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  resetSession();
  isOffline.value = false;
  vi.unstubAllGlobals();
});

describe("experience target picker", () => {
  it("uses explicit bounded email search; never preloads the directory", async () => {
    mount([99]);
    expect(api).not.toHaveBeenCalled();
    expect(html()).toContain("Account #99");
    expect(html()).toContain("Selected accounts: 1 of 100");
    expect(html()).toContain('autocomplete="off"');
    expect(html()).toContain('maxlength="254"');
    expect(buttons().at(-1)).toContain("disabled");
    bindings.query.value = " example.org ";
    expect(api).not.toHaveBeenCalled();
    expect(buttons().at(-1)).not.toContain("disabled");
    await bindings.search();
    expect(api).toHaveBeenCalledExactlyOnceWith("get", "/admin/users", {
      query: { q: "example.org", limit: 25 },
    });
    expect(html()).toContain("alpha@example.org");
    expect(html()).toContain("beta@example.org");
    expect(html()).toContain("Results may be limited");
    expect(checkboxes()).toHaveLength(2);
    expect(
      checkboxes().every((checkbox) => !checkbox.includes("checked")),
    ).toBe(true);
  });

  it.each(["", "  ", "x", "x".repeat(255)])(
    "does not submit invalid search or allow selection of old results (%s)",
    async (query) => {
      mount();
      await search();
      bindings.query.value = query;
      expect(html()).not.toContain("alpha@example.org");
      expect(checkboxes()).toHaveLength(0);
      expect(buttons().at(-1)).toContain("disabled");
      await bindings.search();
      bindings.toggle(42);
      expect(update).not.toHaveBeenCalled();
      expect(api).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    null,
    { ...GRANT, adminUsers: false },
    { ...GRANT, adminExperienceFlags: false },
    { ...GRANT, adminExperienceTargets: "true" },
    { ...GRANT, adminConsole: false },
    { ...GRANT, roles: ["USER", "MODERATOR"] },
    { ...GRANT, roles: ["OWNER"] },
  ])(
    "fails closed without a current valid targeting grant (%j)",
    async (permission) => {
      access.permissions.value = permission;
      mount([7]);
      expect(buttons().every((button) => button.includes("disabled"))).toBe(
        true,
      );
      await search();
      bindings.toggle(42);
      bindings.remove(7);
      expect(api).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(props.modelValue).toEqual([7]);
    },
  );

  it("also blocks actions when disabled by the parent or when offline", async () => {
    mount([7], true);
    await search();
    bindings.remove(7);
    expect(api).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    props.disabled = false;
    await search();
    expect(api).toHaveBeenCalledTimes(1);
    expect(html()).toContain("beta@example.org");
    isOffline.value = true;
    expect(checkboxes()).toHaveLength(0);
    expect(html()).toContain("Account #7");
    expect(html()).not.toContain("beta@example.org");
    expect(bindings.query.value).toBe("");
    await search();
    bindings.remove(7);
    expect(api).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });

  it("emits only ascending unique IDs, and removes members without a directory lookup", async () => {
    mount([99]);
    await search();
    bindings.toggle(99); // Not in the current result set.
    expect(update).not.toHaveBeenCalled();
    bindings.toggle(42);
    expect(props.modelValue).toEqual([42, 99]);
    bindings.toggle(7);
    expect(props.modelValue).toEqual([7, 42, 99]);
    expect(checkboxes().every((checkbox) => checkbox.includes("checked"))).toBe(
      true,
    );
    expect(html()).toContain('aria-label="Remove beta@example.org"');
    bindings.toggle(42);
    expect(props.modelValue).toEqual([7, 99]);
    bindings.query.value = "something else";
    expect(html()).toContain("Account #7");
    expect(html()).not.toContain("beta@example.org");
    bindings.remove(99);
    bindings.remove(42);
    expect(props.modelValue).toEqual([7]);
    expect(update.mock.calls).toEqual([
      [[42, 99]],
      [[7, 42, 99]],
      [[7, 99]],
      [[7]],
    ]);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("enforces the target limit in both rendering and action handlers", async () => {
    mount([7, ...Array.from({ length: MAX_TARGETS - 1 }, (_, i) => 100 + i)]);
    await search();
    expect(checkboxes()[0]).toContain("disabled");
    expect(checkboxes()[1]).not.toContain("disabled");
    bindings.toggle(42);
    expect(update).not.toHaveBeenCalled();
    bindings.toggle(7);
    expect(props.modelValue).toHaveLength(MAX_TARGETS - 1);
    expect(checkboxes()[0]).not.toContain("disabled");
    bindings.toggle(42);
    expect(props.modelValue).toHaveLength(MAX_TARGETS);
    expect(props.modelValue[0]).toBe(42);
  });

  it("shows loading, suppresses duplicate submissions and handles search errors", async () => {
    mount();
    const pending = deferred();
    api.mockReturnValueOnce(pending.promise as never);
    bindings.query.value = "example.org";
    const searching = bindings.search();
    expect(html()).toContain("Loading");
    expect(buttons().at(-1)).toContain("disabled");
    await bindings.search();
    expect(api).toHaveBeenCalledTimes(1);
    pending.resolve({ ok: true, data: { users: [], truncated: false } });
    await searching;
    expect(html()).toContain("No accessible accounts found.");
    api.mockRejectedValueOnce(new Error("network error"));
    await search();
    expect(html()).toContain("User search unavailable.");
    expect(checkboxes()).toHaveLength(0);
    expect(html()).not.toContain("Results may be limited");
  });

  it("drops malformed or duplicate directory records completely", async () => {
    mount();
    api.mockResolvedValueOnce(
      ok({ users: [USERS.users[0], USERS.users[0]], truncated: false }),
    );
    await search();
    expect(html()).toContain("User search unavailable.");
    expect(checkboxes()).toHaveLength(0);
    bindings.toggle(42);
    expect(update).not.toHaveBeenCalled();
  });

  it.each(["permission", "actor", "revision", "offline", "new query"] as const)(
    "drops rendered results and ignores a pending directory result on %s invalidation",
    async (change) => {
      mount([7]);
      await search();
      expect(html()).toContain("beta@example.org");
      const pending = deferred();
      api.mockReturnValueOnce(pending.promise as never);
      const searching = bindings.search();
      if (change === "permission")
        access.permissions.value = { ...GRANT, adminExperienceTargets: false };
      if (change === "actor")
        confirmAccount("another@example.org", null, "2000");
      if (change === "revision") sessionRevision.value++;
      if (change === "offline") isOffline.value = true;
      if (change === "new query") bindings.query.value = "different";
      pending.resolve({ ok: true, data: USERS });
      await searching;
      expect(bindings.rows.value).toEqual([]);
      expect(html()).not.toContain("alpha@example.org");
      expect(html()).not.toContain("beta@example.org");
      expect(html()).toContain("Account #7");
      expect(html()).not.toContain("Results may be limited");
      expect(checkboxes()).toHaveLength(0);
      bindings.toggle(42);
      expect(update).not.toHaveBeenCalled();
      expect(bindings.query.value).toBe(
        change === "new query" ? "different" : "",
      );
    },
  );

  it("keeps email labels transient, discards uncontracted fields and never persists queries/results", async () => {
    mount([7]);
    const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", storage);
    api.mockResolvedValueOnce(
      ok({
        users: [{ ...USERS.users[1], extra: "unexpected-private-metadata" }],
        truncated: false,
      }),
    );
    await search("beta@example.org");
    expect(bindings.rows.value).toEqual([USERS.users[1]]);
    expect(html()).toContain("beta@example.org");
    expect(html()).not.toContain("unexpected-private-metadata");
    expect(storage.setItem).not.toHaveBeenCalled();
    unmount?.();
    unmount = undefined;
    expect(bindings.query.value).toBe("");
    expect(bindings.rows.value).toEqual([]);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});

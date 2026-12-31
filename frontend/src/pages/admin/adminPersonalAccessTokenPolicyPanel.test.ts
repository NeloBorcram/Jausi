import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  nextTick,
  ref,
  ssrContextKey,
  type Ref,
  type SetupContext,
} from "vue";
import { createI18n } from "vue-i18n";
import { request } from "../../api/client";
import AdminPersonalAccessTokenPolicyPanel from "./AdminPersonalAccessTokenPolicyPanel.vue";

vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  request: vi.fn(),
}));
const allowed = ref(true);
vi.mock("../../account/useAdminAccess", () => ({
  useAdminAccess: () => ({ allowed }),
}));
const api = vi.mocked(request);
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
  selection: Ref<string[]>;
  canSave: Ref<boolean>;
  policy: Ref<{ roles: string[]; revision: number } | null>;
  load: () => Promise<void>;
  save: () => Promise<void>;
  result: Ref<string>;
};
const panel = AdminPersonalAccessTokenPolicyPanel as unknown as {
  setup: (props: object, context: SetupContext) => Bindings;
};
let bindings: Bindings;
let unmount: (() => void) | undefined;
const ok = (data: unknown) => ({ ok: true, data }) as never;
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
beforeEach(() => {
  allowed.value = true;
  api.mockReset();
  api.mockResolvedValue(
    ok({ roles: ["OWNER", "ADMIN", "MODERATOR"], revision: 3 }),
  );
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

describe("administrator PAT role policy", () => {
  it("allows explicit USER opt-in with optimistic revision", async () => {
    mount();
    await Promise.resolve();
    await nextTick();
    expect(bindings.selection.value).toEqual(["OWNER", "ADMIN", "MODERATOR"]);
    bindings.selection.value = ["OWNER", "USER"];
    expect(bindings.canSave.value).toBe(true);
    api.mockResolvedValueOnce(ok({ roles: ["OWNER", "USER"], revision: 4 }));
    await bindings.save();
    expect(api).toHaveBeenLastCalledWith(
      "put",
      "/admin/personal-access-token-policy",
      {
        body: { roles: ["OWNER", "USER"], revision: 3 },
      },
    );
    expect(bindings.result.value).toBe("saved");
    expect(bindings.canSave.value).toBe(false);
  });
  it("clears policy immediately on loss of admin access", async () => {
    mount();
    await Promise.resolve();
    await nextTick();
    allowed.value = false;
    expect(bindings.policy.value).toBeNull();
    expect(bindings.canSave.value).toBe(false);
  });
});

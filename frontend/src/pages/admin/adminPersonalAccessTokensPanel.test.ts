import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  nextTick,
  ssrContextKey,
  type Ref,
  type SetupContext,
} from "vue";
import { createI18n } from "vue-i18n";
import { request } from "../../api/client";
import { sessionRevision } from "../../account/useSession";
import AdminPersonalAccessTokensPanel from "./AdminPersonalAccessTokensPanel.vue";

vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  request: vi.fn(),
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
  available: Ref<boolean>;
  secret: Ref<string>;
  name: Ref<string>;
  duration: Ref<number>;
  selected: Ref<string[]>;
  rows: Ref<object[]>;
  canIssue: Ref<boolean>;
  issue: () => Promise<void>;
  revoke: (id: string) => Promise<void>;
};
const panel = AdminPersonalAccessTokensPanel as unknown as {
  setup: (props: object, context: SetupContext) => Bindings;
};
let bindings: Bindings;
let unmount: (() => void) | undefined;
const scopes = ["ingredients:read", "recipes:write"];
const summary = {
  id: "token-id",
  name: "Automation",
  scopes: [scopes[0]],
  createdAt: "2026-12-31T12:00:00Z",
  expiresAt: "2027-01-01T12:00:00Z",
};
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
async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue(ok({ scopes, tokens: [] }));
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});
describe("admin personal access tokens", () => {
  it("uses explicit scopes and validity, shows secret once, revokes token", async () => {
    mount();
    await settle();
    expect(bindings.available.value).toBe(true);
    bindings.name.value = "Automation";
    bindings.duration.value = 24;
    bindings.selected.value = ["ingredients:read"];
    expect(bindings.canIssue.value).toBe(true);
    api.mockResolvedValueOnce(ok({ ...summary, token: "synthetic-secret" }));
    await bindings.issue();
    expect(api).toHaveBeenLastCalledWith(
      "post",
      "/admin/personal-access-tokens",
      {
        body: {
          name: "Automation",
          scopes: ["ingredients:read"],
          validityHours: 24,
        },
      },
    );
    expect(bindings.secret.value).toBe("synthetic-secret");
    expect(bindings.rows.value).toEqual([summary]);
    api.mockResolvedValueOnce(ok(undefined));
    await bindings.revoke("token-id");
    expect(api).toHaveBeenLastCalledWith(
      "delete",
      "/admin/personal-access-tokens/{id}",
      { params: { id: "token-id" } },
    );
    expect(bindings.secret.value).toBe("");
    expect(bindings.rows.value).toEqual([]);
  });

  it("hides disabled feature, discards pending issuance if session changes", async () => {
    api.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 404,
      error: { code: "NOT_FOUND" },
    } as never);
    mount();
    await settle();
    expect(bindings.available.value).toBe(false);
    sessionRevision.value++;
    await settle();
    expect(bindings.available.value).toBe(true);
    bindings.name.value = "Automation";
    bindings.selected.value = ["ingredients:read"];
    let result!: (value: never) => void;
    api.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          result = resolve;
        }),
    );
    const issuance = bindings.issue();
    sessionRevision.value++;
    await settle();
    result(ok({ ...summary, token: "stale-secret" }));
    await issuance;
    expect(bindings.secret.value).toBe("");
    expect(bindings.rows.value).toEqual([]);
  });
});

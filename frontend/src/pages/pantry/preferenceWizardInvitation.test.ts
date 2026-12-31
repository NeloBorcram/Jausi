import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  compile,
  createRenderer,
  defineComponent,
  h,
  nextTick,
  ssrContextKey,
} from "vue";
import { compileScript, parse } from "vue/compiler-sfc";
import { dismissedWizardRevision } from "../../account/preferenceWizard";
import {
  resetSession,
  sessionRevision,
  useSession,
} from "../../account/useSession";
import { isOffline, request } from "../../api/client";
import { i18n } from "../../i18n";
import PreferenceWizardInvitation from "./PreferenceWizardInvitation.vue";
import invitationSource from "./PreferenceWizardInvitation.vue?raw";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  request: vi.fn(),
}));

// Test the real invitation and its session/hint wiring without rendering the long
// account form: separately tested, it sends only the dismiss or completed events.
vi.mock("../account/AccountPreferencesPanel.vue", () => ({
  default: defineComponent({
    props: { wizard: Boolean },
    emits: ["dismiss", "completed"],
    setup(props, { emit }) {
      return () =>
        h("section", { wizard: props.wizard }, [
          h("button", { id: "dismiss", onClick: () => emit("dismiss") }),
          h("button", { id: "save", onClick: () => emit("completed") }),
        ]);
    },
  }),
}));

// An in-memory Vue host: execute actual setup, watchers, rendering and emitted
// events without a browser or fake DOM dependency.
type Host = {
  kind: string;
  text: string;
  props: Record<string, unknown>;
  parent: Host | null;
  children: Host[];
};

function node(kind: string, text = ""): Host {
  return { kind, text, props: {}, parent: null, children: [] };
}

function remove(child: Host): void {
  if (!child.parent) return;
  const siblings = child.parent.children;
  const index = siblings.indexOf(child);
  if (index >= 0) siblings.splice(index, 1);
  child.parent = null;
}

const renderer = createRenderer<Host, Host>({
  createElement: (kind) => node(kind),
  createText: (text) => node("#text", text),
  createComment: (text) => node("#comment", text),
  setText: (target, text) => (target.text = text),
  setElementText: (target, text) => {
    target.text = text;
    target.children = [];
  },
  insert(child, parent, anchor = null) {
    remove(child);
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(
      index < 0 ? parent.children.length : index,
      0,
      child,
    );
    child.parent = parent;
  },
  remove,
  parentNode: (target) => target.parent,
  nextSibling: (target) => {
    const siblings = target.parent?.children ?? [];
    return siblings[siblings.indexOf(target) + 1] ?? null;
  },
  patchProp: (target, key, _previous, next) => (target.props[key] = next),
});

function find(
  root: Host,
  match: (candidate: Host) => boolean,
): Host | undefined {
  if (match(root)) return root;
  for (const child of root.children) {
    const found = find(child, match);
    if (found) return found;
  }
  return undefined;
}

function click(root: Host, id: string): void {
  const button = find(root, (candidate) => candidate.props.id === id);
  expect(button).toBeDefined();
  (button!.props.onClick as () => void)();
}

async function settle(): Promise<void> {
  // Both server hints and the authoritative session checks are asynchronous.
  for (let turn = 0; turn < 5; turn++) {
    await Promise.resolve();
    await nextTick();
  }
}

const session = useSession();
const api = vi.mocked(request);
let cleanup: (() => void) | null = null;
let featureAnswer: unknown;
let sessionAnswer: unknown;
const opened = (root: Host) =>
  find(
    root,
    (candidate) =>
      candidate.kind === "section" && candidate.props.wizard === true,
  );
const status = (root: Host) =>
  find(root, (candidate) => candidate.props.role === "status");

// Vitest's Node transformation provides ssrRender, not client render. Compile
// the real template for the custom renderer; keep the real SFC setup unchanged.
const { descriptor } = parse(invitationSource);
const bindings = compileScript(descriptor, {
  id: "preference-wizard-test",
}).bindings;
const Invitation = {
  ...PreferenceWizardInvitation,
  render: compile(descriptor.template!.content, {
    prefixIdentifiers: true,
    bindingMetadata: bindings,
  }),
} as unknown as typeof PreferenceWizardInvitation;

function mount() {
  const root = node("root");
  const closed = vi.fn();
  const app = renderer
    .createApp({
      render: () => h(Invitation, { onClose: closed }),
    })
    .use(i18n);
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.mount(root);
  cleanup = () => app.unmount();
  return { root, closed };
}

function signIn(id = "42", email = "member@example.org") {
  session.state.value = "signedIn";
  session.accountId.value = id;
  session.email.value = email;
  sessionRevision.value++;
  sessionAnswer = { ok: true, data: { accountId: id, email } };
}

beforeEach(() => {
  resetSession();
  dismissedWizardRevision.value = null;
  isOffline.value = false;
  i18n.global.locale.value = "de";
  featureAnswer = {
    ok: true,
    data: { developerPreview: false, preferenceWizard: true },
  };
  signIn();
  api.mockReset();
  api.mockImplementation((async (method: string, path: string) => {
    expect(method).toBe("get");
    if (path === "/auth/features") return featureAnswer;
    if (path === "/session") return sessionAnswer;
    throw new Error(`Unexpected request: ${path}`);
  }) as never);
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  resetSession();
  isOffline.value = false;
  dismissedWizardRevision.value = null;
});

describe("preference wizard invitation", () => {
  it("requests hints and current session on mount, dismisses without a write, and resets for another session", async () => {
    const { root, closed } = mount();
    await settle();
    expect(opened(root)).toBeDefined();
    expect(api.mock.calls).toEqual([
      ["get", "/auth/features"],
      ["get", "/session"],
    ]);

    click(root, "dismiss");
    await settle();
    expect(opened(root)).toBeUndefined();
    expect(status(root)).toBeUndefined();
    expect(closed).toHaveBeenCalledOnce();
    expect(api).toHaveBeenCalledTimes(2);

    signIn("43", "other@example.org");
    await settle();
    expect(opened(root)).toBeDefined();
    expect(api.mock.calls.slice(2)).toEqual([
      ["get", "/auth/features"],
      ["get", "/session"],
    ]);
  });

  it("announces completion, then removes that feedback when connectivity or session changes", async () => {
    const { root, closed } = mount();
    await settle();
    click(root, "save");
    await settle();
    expect(opened(root)).toBeUndefined();
    expect(status(root)?.text).toBe("Kochvorlieben gespeichert.");
    expect(closed).toHaveBeenCalledOnce();

    isOffline.value = true;
    await settle();
    expect(status(root)).toBeUndefined();
    isOffline.value = false;
    await settle();
    expect(opened(root)).toBeUndefined();
    // Reconnect revalidates the shared context, even when the wizard stays dismissed.
    expect(api).toHaveBeenCalledTimes(4);

    signIn("43", "other@example.org");
    await settle();
    expect(opened(root)).toBeDefined();
  });

  it("fails closed on unavailable exposure or session and rechecks after reconnect", async () => {
    featureAnswer = { ok: false, kind: "offline" };
    const { root } = mount();
    await settle();
    expect(opened(root)).toBeUndefined();
    expect(api.mock.calls).toEqual([["get", "/auth/features"]]);

    featureAnswer = {
      ok: true,
      data: { developerPreview: false, preferenceWizard: true },
    };
    sessionAnswer = { ok: false, kind: "offline" };
    sessionRevision.value++;
    await settle();
    expect(opened(root)).toBeUndefined();

    isOffline.value = true;
    await settle();
    const before = api.mock.calls.length;
    expect(opened(root)).toBeUndefined();
    sessionAnswer = {
      ok: true,
      data: { accountId: "42", email: "member@example.org" },
    };
    isOffline.value = false;
    await settle();
    expect(opened(root)).toBeDefined();
    expect(api.mock.calls.slice(before)).toEqual([
      ["get", "/auth/features"],
      ["get", "/session"],
    ]);
  });

  it("never fetches hints for an unknown account, and a late hint cannot reopen an unmounted pane", async () => {
    session.state.value = "unknown";
    const { root } = mount();
    await settle();
    expect(opened(root)).toBeUndefined();
    expect(api).not.toHaveBeenCalled();

    let resolve!: (value: unknown) => void;
    featureAnswer = new Promise((done) => (resolve = done));
    signIn();
    await settle();
    expect(api.mock.calls).toEqual([["get", "/auth/features"]]);
    cleanup?.();
    cleanup = null;
    resolve({
      ok: true,
      data: { developerPreview: false, preferenceWizard: true },
    });
    await settle();
    expect(opened(root)).toBeUndefined();
    expect(api).toHaveBeenCalledTimes(1);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Vue from "vue";
import { createRenderer, nextTick, ssrContextKey } from "vue";
import {
  resetSession,
  sessionRevision,
  useSession,
} from "../../account/useSession";
import { isOffline, request, type ResponseData } from "../../api/client";
import { i18n } from "../../i18n";
import AccountPreferencesPanel from "./AccountPreferencesPanel.vue";
import source from "./AccountPreferencesPanel.vue?raw";
import StarterCatalog from "../recipes/StarterCatalog.vue";
import catalogSource from "../recipes/StarterCatalog.vue?raw";
import { selectMatchedStarterRecipes } from "../../recipes/starterCatalog";
import { compile } from "@vue/compiler-dom";
import { compileScript, parse } from "vue/compiler-sfc";

// Vitest's Node target normally compiles SFC templates for SSR. Compile the same
// source as a client render function for mounted lifecycle and event testing.
const { descriptor } = parse(source);
const { bindings } = compileScript(descriptor, { id: "profile-panel-test" });
const { code } = compile(descriptor.template!.content, {
  mode: "function",
  prefixIdentifiers: true,
  bindingMetadata: bindings,
});
const MountedPanel = {
  ...AccountPreferencesPanel,
  render: new Function("Vue", code)(Vue),
};
const catalogDescriptor = parse(catalogSource).descriptor;
const catalogBindings = compileScript(catalogDescriptor, {
  id: "starter-catalog-test",
}).bindings;
const catalogRender = compile(
  catalogDescriptor.template!.content.replace(" as HTMLDetailsElement", ""),
  {
    mode: "function",
    prefixIdentifiers: true,
    bindingMetadata: catalogBindings,
  },
).code;
const MountedCatalog = {
  ...StarterCatalog,
  render: new Function("Vue", catalogRender)(Vue),
};

vi.mock("../recipes/StarterGuide.vue", () => ({
  default: Vue.defineComponent({
    emits: ["apply"],
    setup(_props, { emit }) {
      return () =>
        Vue.h(
          "button",
          {
            class: "test-guide-action",
            onClick: () =>
              emit("apply", { query: "", filter: "vegan", sort: "time" }),
          },
          "Guide",
        );
    },
  }),
}));
vi.mock("../recipes/RecipeThumbnail.vue", () => ({
  default: { render: () => Vue.h("div") },
}));

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  request: vi.fn(),
}));

// A small host tree for Vue's actual mounted component and v-model directives.
// This exercises form events and lifecycle without replacing the component or
// requiring a browser executable. Browser constraint validation/layout is separate.
class Node {
  parent: Node | null = null;
  children: Node[] = [];
  props: Record<string, unknown> = {};
  text = "";
  value: unknown = "";
  type = "";
  checked = false;
  selected = false;
  open = false;
  multiple = false;
  private listeners = new Map<string, ((event: unknown) => void)[]>();
  readonly focus = vi.fn();

  constructor(readonly tag: string) {}

  get parentNode() {
    return this.parent;
  }
  get options() {
    return this.children.filter((node) => node.tag === "option");
  }
  get selectedIndex() {
    return this.options.findIndex((option) => option.selected);
  }
  set selectedIndex(index: number) {
    this.options.forEach((option, i) => (option.selected = i === index));
  }
  getRootNode() {
    return this;
  }
  addEventListener(type: string, handler: (event: unknown) => void) {
    const handlers = this.listeners.get(type) ?? [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }
  querySelectorAll(selector: string): Node[] {
    return descendants(this).filter((node) =>
      String(node.props.class ?? "")
        .split(" ")
        .includes(selector.slice(1)),
    );
  }
  querySelector(selector: string): Node | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  fire(type: "click" | "submit" | "change" | "input" | "toggle") {
    const event = {
      target: this,
      currentTarget: this,
      preventDefault: vi.fn(),
    };
    for (const handler of this.listeners.get(type) ?? []) handler(event);
    const handler = this.props[`on${type[0].toUpperCase()}${type.slice(1)}`];
    if (typeof handler === "function") handler(event);
  }
}

function detach(node: Node) {
  if (!node.parent) return;
  node.parent.children = node.parent.children.filter((child) => child !== node);
  node.parent = null;
}
const renderer = createRenderer<Node, Node>({
  createElement: (tag) => new Node(tag),
  createText: (text) => Object.assign(new Node("#text"), { text }),
  createComment: (text) => Object.assign(new Node("#comment"), { text }),
  setText: (node, text) => (node.text = text),
  setElementText: (node, text) => {
    for (const child of node.children) child.parent = null;
    node.children = [];
    node.text = text;
  },
  parentNode: (node) => node.parent,
  nextSibling: (node) =>
    node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  patchProp: (node, key, _old, value) => {
    node.props[key] = value;
    if (key === "value") Object.assign(node, { value, _value: value });
    if (key === "type") node.type = String(value);
    if (key === "open") node.open = Boolean(value);
  },
  insert: (node, parent, anchor) => {
    detach(node);
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node);
    node.parent = parent;
  },
  remove: detach,
});
function descendants(node: Node): Node[] {
  return [node, ...node.children.flatMap(descendants)];
}
function text(node: Node): string {
  return [node.text, ...node.children.map(text)].join("");
}
function find(
  node: Node,
  predicate: (node: Node) => boolean,
): Node | undefined {
  return descendants(node).find(predicate);
}
const element = (root: Node, id: string) =>
  find(root, (node) => node.props.id === id);
const button = (root: Node, label: string) =>
  find(root, (node) => node.tag === "button" && text(node).trim() === label);
const tag = (root: Node, name: string) =>
  find(root, (node) => node.tag === name);
const role = (root: Node, value: string) =>
  find(root, (node) => node.props.role === value);
async function settle() {
  for (let i = 0; i < 10; i++) await nextTick();
}
async function click(root: Node, label: string) {
  const target = button(root, label);
  expect(target, label).toBeDefined();
  target!.fire("click");
  await settle();
}
async function choose(root: Node, id: string, value: string) {
  const input = element(root, id)!;
  const index = input.options.findIndex((option) => option.value === value);
  expect(index).toBeGreaterThanOrEqual(0);
  input.selectedIndex = index;
  input.fire("change");
  await settle();
}
async function type(root: Node, id: string, value: string) {
  const input = element(root, id)!;
  input.value = value;
  input.fire("input");
  await settle();
}
async function submit(root: Node) {
  tag(root, "form")!.fire("submit");
  await settle();
}

type Preferences = ResponseData<"/account/preferences", "get">;
const initial: Preferences = {
  enabled: true,
  diet: "FLEXIBLE",
  preferredCookingMinutes: 30,
  preferredServings: 2,
  householdSize: 2,
  cookingSkill: "BEGINNER",
  preferredEffort: "SIMPLE",
  preferredCuisine: "AUSTRIAN",
  preferredBudget: "BALANCED",
  dislikedIngredients: ["OLIVES"],
  availableEquipment: ["OVEN"],
  preferredCategories: ["DINNER"],
};
const legacy: Preferences = {
  enabled: true,
  diet: null,
  preferredCookingMinutes: null,
  preferredServings: null,
};
const actor = { email: "test@example.org", accountId: "42", avatar: null };
const ok = (data: unknown) => ({ ok: true, data });
const failed = { ok: false, kind: "offline" };
const mock = vi.mocked(request);
let profile: unknown;
let sessionData: unknown;
let saveResponse: (body: Record<string, unknown>) => unknown | Promise<unknown>;
const mounted: (() => void)[] = [];

function deferred() {
  let finish: (value: unknown) => void = () => {};
  const promise = new Promise((resolve) => (finish = resolve));
  return { promise, finish };
}
function writes() {
  return mock.mock.calls.filter(([method]) => method === "put");
}
async function panel(wizard = true) {
  const root = new Node("root");
  const dismiss = vi.fn();
  const completed = vi.fn();
  const app = renderer.createApp(MountedPanel, {
    wizard,
    onDismiss: dismiss,
    onCompleted: completed,
  });
  // The actual Vue directive performs a root-node check for number inputs.
  vi.stubGlobal("Document", class {});
  vi.stubGlobal("ShadowRoot", class {});
  vi.stubGlobal("document", {
    getElementById: (id: string) => element(root, id),
  });
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.use(i18n);
  app.mount(root);
  mounted.push(() => app.unmount());
  await settle();
  return { root, dismiss, completed };
}
beforeEach(() => {
  resetSession();
  isOffline.value = false;
  const session = useSession();
  session.email.value = actor.email;
  session.accountId.value = actor.accountId;
  session.state.value = "signedIn";
  i18n.global.locale.value = "de";
  profile = initial;
  sessionData = actor;
  saveResponse = (body) => ok({ ...(profile as object), ...body });
  mock.mockReset();
  mock.mockImplementation((async (
    method: string,
    path: string,
    options?: { body: Record<string, unknown> },
  ) => {
    if (method === "get" && path === "/account/preferences") return ok(profile);
    if (method === "get" && path === "/session") return ok(sessionData);
    if (method === "put" && path === "/account/preferences")
      return saveResponse(options!.body);
    throw new Error(`Unexpected API request: ${method} ${path}`);
  }) as never);
});
afterEach(() => {
  for (const cleanup of mounted.splice(0)) cleanup();
  vi.unstubAllGlobals();
  isOffline.value = false;
  resetSession();
});

describe("optional preference panel, mounted with the real Vue form", () => {
  it.each([
    { ...initial, enabled: false },
    { ...initial, diet: "unknown" },
    { ...initial, preferredCookingMinutes: 241 },
    { ...initial, cookingSkill: "unknown" },
    { ...initial, availableEquipment: ["OVEN", "OVEN"] },
  ])("hides disabled or invalid data without using it %j", async (data) => {
    profile = data;
    const { root } = await panel();
    expect(tag(root, "section")).toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(1);
    expect(writes()).toHaveLength(0);
  });

  it("does not load or display the wizard without a valid stable account or online session", async () => {
    useSession().accountId.value = null;
    const { root } = await panel();
    expect(mock).not.toHaveBeenCalled();
    expect(tag(root, "section")).toBeUndefined();
    isOffline.value = true;
    useSession().accountId.value = actor.accountId;
    await settle();
    expect(mock).not.toHaveBeenCalled();
    expect(tag(root, "section")).toBeUndefined();
  });

  it("loads current data, opens compact wizard, expands and saves explicit changes only", async () => {
    const { root, completed, dismiss } = await panel();
    expect(mock.mock.calls.map(([method, path]) => [method, path])).toEqual([
      ["get", "/account/preferences"],
      ["get", "/session"],
    ]);
    expect(tag(root, "form")).toBeUndefined();
    await click(root, "Kochvorlieben festlegen");
    expect(element(root, "profile-diet")?.focus).toHaveBeenCalled();
    expect(element(root, "profile-household")).toBeUndefined();
    expect(element(root, "profile-minutes")?.value).toBe("30");
    await choose(root, "profile-diet", "VEGAN");
    await type(root, "profile-minutes", "20");
    await type(root, "profile-servings", "");
    await click(root, "Weitere Vorlieben");
    expect(button(root, "Weniger Vorlieben")?.props["aria-expanded"]).toBe(
      true,
    );
    await type(root, "profile-household", "3");
    await choose(root, "profile-skill", "INTERMEDIATE");
    const oven = element(root, "profile-availableEquipment-oven")!;
    const blender = element(root, "profile-availableEquipment-blender")!;
    expect(oven.checked).toBe(true);
    blender.checked = true;
    blender.fire("change");
    await settle();
    await click(root, "Weniger Vorlieben");
    expect(element(root, "profile-household")).toBeUndefined();
    expect(writes()).toHaveLength(0);
    await submit(root);
    expect(writes()).toEqual([
      [
        "put",
        "/account/preferences",
        {
          body: {
            diet: "VEGAN",
            preferredCookingMinutes: 20,
            preferredServings: null,
            householdSize: 3,
            cookingSkill: "INTERMEDIATE",
            availableEquipment: ["OVEN", "BLENDER"],
          },
        },
      ],
    ]);
    expect(completed).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
    expect(tag(root, "form")).toBeUndefined();
    expect(text(role(root, "status")!)).toContain("Kochvorlieben gespeichert");
  });

  it("opens a range without inventing a preference, clamps the bounds and saves the selected span", async () => {
    profile = {
      ...initial,
      preferredCookingMinutes: null,
      preferredCookingMinutesMin: null,
      preferredCookingMinutesMax: null,
    };
    const { root, completed } = await panel();
    await click(root, "Kochvorlieben festlegen");
    const enabled = element(root, "profile-time-enabled")!;
    expect(enabled.checked).toBe(false);
    expect(element(root, "profile-time-min")?.props.disabled).toBe(true);
    const minimum = element(root, "profile-time-min")!;
    const maximum = element(root, "profile-time-max")!;
    enabled.checked = true;
    enabled.fire("change");
    await settle();
    expect(minimum.props.disabled).toBe(false);
    expect(minimum.props.value).toBe(15);
    expect(maximum.props.value).toBe(45);
    await type(root, "profile-time-min", "60");
    expect(Number(minimum.value)).toBe(45);
    expect(minimum.props["aria-valuetext"]).toContain("45");
    await type(root, "profile-time-max", "90");
    await type(root, "profile-time-min", "30");
    expect(tag(root, "output") && text(tag(root, "output")!)).toContain(
      "30–90",
    );
    await submit(root);
    expect(writes()[0]?.[2]).toMatchObject({
      body: {
        preferredCookingMinutes: 90,
        preferredCookingMinutesMin: 30,
        preferredCookingMinutesMax: 90,
      },
    });
    expect(completed).toHaveBeenCalledOnce();
  });

  it("shows legacy exact values as equal bounds and clears the time span alone", async () => {
    profile = {
      ...initial,
      preferredCookingMinutesMin: 30,
      preferredCookingMinutesMax: 30,
    };
    const { root } = await panel(false);
    await click(root, "Kochvorlieben bearbeiten");
    expect(element(root, "profile-time-min")?.props.value).toBe(30);
    expect(element(root, "profile-time-max")?.props.value).toBe(30);
    const enabled = element(root, "profile-time-enabled")!;
    expect(enabled.checked).toBe(true);
    enabled.checked = false;
    enabled.fire("change");
    await settle();
    await submit(root);
    expect(writes()[0]?.[2]).toMatchObject({
      body: {
        diet: "FLEXIBLE",
        preferredCookingMinutes: null,
        preferredCookingMinutesMin: null,
        preferredCookingMinutesMax: null,
        preferredServings: 2,
      },
    });
  });

  it.each([
    { preferredCookingMinutesMin: 30 },
    { preferredCookingMinutesMin: 60, preferredCookingMinutesMax: 30 },
    { preferredCookingMinutesMin: 0, preferredCookingMinutesMax: 30 },
    { preferredCookingMinutesMin: null, preferredCookingMinutesMax: 30 },
    { preferredCookingMinutesMin: 15, preferredCookingMinutesMax: 60 },
  ])("rejects malformed or contradictory range data %j", async (range) => {
    profile = { ...initial, ...range };
    const { root } = await panel(false);
    expect(tag(root, "section")).toBeUndefined();
    expect(writes()).toHaveLength(0);
  });

  it("rejects invalid slider input, clamps the maximum, and clears both bounds with other preferences", async () => {
    profile = {
      ...initial,
      preferredCookingMinutes: 45,
      preferredCookingMinutesMin: 15,
      preferredCookingMinutesMax: 45,
    };
    const { root } = await panel(false);
    await click(root, "Kochvorlieben bearbeiten");
    await type(root, "profile-time-max", "0");
    expect(element(root, "profile-time-max")?.props.value).toBe(45);
    await type(root, "profile-time-min", "15.5");
    expect(element(root, "profile-time-min")?.props.value).toBe(15);
    await type(root, "profile-time-max", "10");
    expect(Number(element(root, "profile-time-max")?.value)).toBe(15);
    expect(text(tag(root, "output")!)).toContain("15 Min.");
    await click(root, "Alle Angaben entfernen");
    expect(writes()[0]?.[2]).toMatchObject({
      body: {
        diet: null,
        preferredCookingMinutes: null,
        preferredCookingMinutesMin: null,
        preferredCookingMinutesMax: null,
        preferredServings: null,
        preferredCategories: null,
      },
    });
  });

  it("skips before starting and cancels changed values without a write", async () => {
    const { root, dismiss, completed } = await panel();
    await click(root, "Jetzt nicht");
    await click(root, "Kochvorlieben festlegen");
    await choose(root, "profile-diet", "VEGETARIAN");
    await click(root, "Jetzt nicht");
    expect(dismiss).toHaveBeenCalledTimes(2);
    expect(completed).not.toHaveBeenCalled();
    expect(writes()).toHaveLength(0);
    await click(root, "Kochvorlieben festlegen");
    expect(
      element(root, "profile-diet")?.options.find((option) => option.selected)
        ?.value,
    ).toBe("FLEXIBLE");
  });

  it("keeps legacy profile fields out of new requests", async () => {
    profile = legacy;
    const { root, completed } = await panel();
    await click(root, "Kochvorlieben festlegen");
    expect(button(root, "Weitere Vorlieben")).toBeUndefined();
    await choose(root, "profile-diet", "VEGETARIAN");
    await submit(root);
    expect(writes()).toEqual([
      [
        "put",
        "/account/preferences",
        {
          body: {
            diet: "VEGETARIAN",
            preferredCookingMinutes: null,
            preferredServings: null,
          },
        },
      ],
    ]);
    expect(completed).toHaveBeenCalledTimes(1);
  });

  it("rejects out-of-range input and reveals invalid hidden household size", async () => {
    const { root } = await panel();
    await click(root, "Kochvorlieben festlegen");
    await type(root, "profile-minutes", "241");
    await submit(root);
    expect(role(root, "alert")).toBeDefined();
    expect(writes()).toHaveLength(0);
    await type(root, "profile-minutes", "20");
    await click(root, "Weitere Vorlieben");
    await type(root, "profile-household", "21");
    await click(root, "Weniger Vorlieben");
    await submit(root);
    expect(role(root, "alert")).toBeDefined();
    expect(element(root, "profile-household")).toBeDefined();
    expect(writes()).toHaveLength(0);
  });

  it("allows retry after a refused save but never retries automatically", async () => {
    const { root, completed } = await panel();
    await click(root, "Kochvorlieben festlegen");
    saveResponse = () => failed;
    await submit(root);
    expect(role(root, "alert")).toBeDefined();
    expect(completed).not.toHaveBeenCalled();
    expect(writes()).toHaveLength(1);
    expect(tag(root, "fieldset")?.props.disabled).toBe(false);
    saveResponse = (body) => ok({ ...initial, ...body });
    await submit(root);
    expect(writes()).toHaveLength(2);
    expect(completed).toHaveBeenCalledTimes(1);
  });

  it("rejects a stale load after logout or a mismatched server identity", async () => {
    const pending = deferred();
    mock.mockImplementationOnce((() => pending.promise) as never);
    const { root } = await panel();
    useSession().state.value = "signedOut";
    pending.finish(ok(initial));
    await settle();
    expect(tag(root, "section")).toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(1);
    sessionData = { ...actor, accountId: "43" };
    useSession().state.value = "signedIn";
    await settle();
    expect(tag(root, "section")).toBeUndefined();
    expect(writes()).toHaveLength(0);
  });

  it("rechecks the actor before a save and hides the panel on another session", async () => {
    const { root, completed } = await panel();
    await click(root, "Kochvorlieben festlegen");
    sessionData = { ...actor, accountId: "43" };
    await submit(root);
    expect(tag(root, "section")).toBeUndefined();
    expect(writes()).toHaveLength(0);
    expect(completed).not.toHaveBeenCalled();
  });

  it("ignores a pending write result after an account invalidation and blocks repeat submit", async () => {
    const { root, completed, dismiss } = await panel();
    const pending = deferred();
    saveResponse = () => pending.promise;
    await click(root, "Kochvorlieben festlegen");
    await submit(root);
    expect(tag(root, "fieldset")?.props.disabled).toBe(true);
    await submit(root);
    await click(root, "Jetzt nicht");
    expect(writes()).toHaveLength(1);
    expect(dismiss).not.toHaveBeenCalled();
    useSession().state.value = "signedOut";
    sessionRevision.value++;
    pending.finish(ok(initial));
    await settle();
    expect(tag(root, "section")).toBeUndefined();
    expect(completed).not.toHaveBeenCalled();
  });

  it("does not complete if the account changes on confirmation after a successful response", async () => {
    const { root, completed } = await panel();
    await click(root, "Kochvorlieben festlegen");
    saveResponse = () => {
      sessionData = { ...actor, accountId: "43" };
      return ok(initial);
    };
    await submit(root);
    expect(writes()).toHaveLength(1);
    expect(completed).not.toHaveBeenCalled();
    expect(tag(root, "section")).toBeUndefined();
  });

  it("the account settings form shows complete fields and explicit clear resets all values", async () => {
    const { root, completed } = await panel(false);
    await click(root, "Kochvorlieben bearbeiten");
    expect(element(root, "profile-household")).toBeDefined();
    expect(button(root, "Weitere Vorlieben")).toBeUndefined();
    await click(root, "Alle Angaben entfernen");
    expect(writes()).toEqual([
      [
        "put",
        "/account/preferences",
        {
          body: {
            diet: null,
            preferredCookingMinutes: null,
            preferredServings: null,
            householdSize: null,
            cookingSkill: null,
            preferredEffort: null,
            preferredCuisine: null,
            preferredBudget: null,
            dislikedIngredients: null,
            availableEquipment: null,
            preferredCategories: null,
          },
        },
      ],
    ]);
    expect(completed).not.toHaveBeenCalled();
    expect(tag(root, "form")).toBeUndefined();
  });
});

describe("starter catalogue timing preference", () => {
  const criteria = {
    query: "",
    filter: "all",
    quickOnly: false,
    fewOnly: false,
    sort: "curated",
  };
  const expected = () => selectMatchedStarterRecipes("de", criteria, null);
  const links = (root: Node) =>
    root.querySelectorAll(".starter-catalog__link").map((node) => text(node));
  const names = (recipes: ReturnType<typeof expected>) =>
    recipes.slice(0, 12).map((recipe) => recipe.name);
  async function mountCatalog(props: Record<string, unknown> = {}) {
    const root = new Node("root");
    vi.stubGlobal("Document", class {});
    vi.stubGlobal("ShadowRoot", class {});
    const app = renderer.createApp(MountedCatalog, props);
    app.provide(ssrContextKey, { modules: new Set<string>() });
    app.use(i18n);
    app.component(
      "RouterLink",
      Vue.defineComponent({
        setup(_props, { slots }) {
          return () => Vue.h("a", slots.default?.());
        },
      }),
    );
    app.mount(root);
    mounted.push(() => app.unmount());
    await settle();
    const details = tag(root, "details")!;
    return { root, details };
  }
  async function toggle(details: Node, open: boolean) {
    details.open = open;
    details.fire("toggle");
    await settle();
  }

  it("only requests preferences on opening and softly boosts the preferred span", async () => {
    const list = expected();
    const preferred = list.find(
      (recipe) => recipe.minutes !== list[0]!.minutes,
    )!;
    const time = preferred.minutes;
    profile = {
      ...initial,
      preferredCookingMinutes: time,
      preferredCookingMinutesMin: time,
      preferredCookingMinutesMax: time,
    };
    const { root, details } = await mountCatalog();
    expect(mock).not.toHaveBeenCalled();
    expect(links(root)).toEqual(names(list));

    await toggle(details, true);
    expect(mock.mock.calls.map(([method, path]) => [method, path])).toEqual([
      ["get", "/account/preferences"],
      ["get", "/session"],
    ]);
    const boosted = [
      ...list.filter((recipe) => recipe.minutes === time),
      ...list.filter((recipe) => recipe.minutes !== time),
    ];
    expect(links(root)).toEqual(names(boosted));
    const sort = find(root, (node) => String(node.props.id).endsWith("-sort"))!;
    await choose(root, String(sort.props.id), "time");
    expect(links(root)).toEqual(
      names(
        selectMatchedStarterRecipes("de", { ...criteria, sort: "time" }, null),
      ),
    );
    await choose(root, String(sort.props.id), "curated");
    expect(links(root)).toEqual(names(boosted));
    await toggle(details, false);
    expect(links(root)).toEqual(names(list));
    expect(writes()).toHaveLength(0);
  });

  it("ignores disabled or invalid time data and an account change during lookup", async () => {
    const list = expected();
    const time = list.find(
      (recipe) => recipe.minutes !== list[0]!.minutes,
    )!.minutes;
    profile = { ...initial, enabled: false };
    const { root, details } = await mountCatalog();
    await toggle(details, true);
    expect(links(root)).toEqual(names(list));
    expect(mock.mock.calls.map(([, path]) => path)).toEqual([
      "/account/preferences",
    ]);
    await toggle(details, false);

    profile = {
      ...initial,
      preferredCookingMinutes: time,
      preferredCookingMinutesMin: time + 1,
      preferredCookingMinutesMax: time,
    };
    await toggle(details, true);
    expect(links(root)).toEqual(names(list));
    await toggle(details, false);

    profile = {
      ...initial,
      preferredCookingMinutes: time,
      preferredCookingMinutesMin: time,
      preferredCookingMinutesMax: time,
    };
    sessionData = { ...actor, accountId: "43" };
    await toggle(details, true);
    expect(links(root)).toEqual(names(list));
    await toggle(details, false);
    isOffline.value = true;
    const requests = mock.mock.calls.length;
    await toggle(details, true);
    expect(mock).toHaveBeenCalledTimes(requests);
    expect(links(root)).toEqual(names(list));
  });

  it("preserves explicit guide and pantry choices, lists more results, and restores the preferred ordering on reset", async () => {
    const list = expected();
    const time = list.find(
      (recipe) => recipe.minutes !== list[0]!.minutes,
    )!.minutes;
    const pantry = new Set(
      list[0]!.ingredients.map((line) => line.ingredientId),
    );
    profile = {
      ...initial,
      preferredCookingMinutes: time,
      preferredCookingMinutesMin: time,
      preferredCookingMinutesMax: time,
    };
    const { root, details } = await mountCatalog({ pantryIds: pantry });
    await toggle(details, true);
    expect(links(root)).toHaveLength(12);
    const more = root.querySelector(".starter-catalog__more")!;
    expect(more).not.toBeNull();
    more.fire("click");
    await settle();
    expect(links(root).length).toBeGreaterThan(12);
    expect(
      root.querySelectorAll(".starter-catalog__link")[12]?.focus,
    ).toHaveBeenCalled();

    const guide = root.querySelector(".test-guide-action")!;
    guide.fire("click");
    await settle();
    expect(links(root)).toEqual(
      names(
        selectMatchedStarterRecipes(
          "de",
          { ...criteria, filter: "vegan", sort: "time" },
          null,
        ),
      ),
    );
    const status = root.querySelector(".starter-catalog__status")!;
    const reset = tag(status, "button")!;
    reset.fire("click");
    await settle();
    const boosted = [
      ...list.filter((recipe) => recipe.minutes === time),
      ...list.filter((recipe) => recipe.minutes !== time),
    ];
    expect(links(root)).toEqual(names(boosted));
    const trigger = root.querySelector(".starter-catalog__match-trigger")!;
    tag(trigger, "button")!.fire("click");
    await settle();
    expect(links(root)).toEqual(
      names(
        selectMatchedStarterRecipes(
          "de",
          { ...criteria, sort: "pantry" },
          pantry,
        ),
      ),
    );
    expect(
      root.querySelector(".starter-catalog__link")?.focus,
    ).toHaveBeenCalled();
  });

  it("does not display a late preference response once the catalogue closes", async () => {
    const list = expected();
    const time = list.find(
      (recipe) => recipe.minutes !== list[0]!.minutes,
    )!.minutes;
    const response = deferred();
    const { root, details } = await mountCatalog();
    mock.mockImplementation(((_method: string, path: string) =>
      path === "/account/preferences" ? response.promise : ok(actor)) as never);
    await toggle(details, true);
    expect(mock).toHaveBeenCalledTimes(1);
    await toggle(details, false);
    response.finish(
      ok({
        ...initial,
        preferredCookingMinutes: time,
        preferredCookingMinutesMin: time,
        preferredCookingMinutesMax: time,
      }),
    );
    await settle();
    expect(mock).toHaveBeenCalledTimes(1);
    expect(links(root)).toEqual(names(list));
  });
});

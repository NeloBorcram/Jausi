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
import { integrationRequest, isOffline, request } from "../../api/client";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../../account/useSession";
import { i18n } from "../../i18n";
import type { Recipe, RecipeInput } from "../../recipes/types";
import type { SaveResult } from "../../recipes/useSectionSave";
import type {
  CookingContent,
  CookingLayout,
  StepDetail,
  VariantKind,
} from "../../recipes/adaptiveCooking";
import {
  adaptiveTemplate,
  downloadPortableRecipe,
  portableTemplate,
  type PortableRecipe,
  type RecipePreview,
} from "../../recipes/portableRecipe";
import { useCookingLayout } from "../../recipes/useCookingLayout";
import AdminCookingLayoutPanel from "../admin/AdminCookingLayoutPanel.vue";
import AdaptiveRecipeEditor from "./AdaptiveRecipeEditor.vue";
import AdaptiveStepHelp from "./AdaptiveStepHelp.vue";
import RecipeImportPanel from "./RecipeImportPanel.vue";

const routePush = vi.hoisted(() => vi.fn());
vi.mock("vue-router", async (original) => ({
  ...(await original<typeof import("vue-router")>()),
  useRouter: () => ({ push: routePush }),
}));
vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  integrationRequest: vi.fn(),
  request: vi.fn(),
}));
vi.mock("../../account/useAdminAccess", () => ({
  useAdminAccess: () => access,
}));
vi.mock("../../components/IngredientInput.vue", () => ({
  default: defineComponent({ render: () => null }),
}));

const access = { allowed: ref(true) };
const imported = vi.mocked(integrationRequest);
const admin = vi.mocked(request);
const ok = (data: unknown) => ({ ok: true, data }) as never;
const unavailable = { ok: false, kind: "offline" } as never;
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
type SfcSetup<Props extends object, Bindings> = {
  setup: (props: Props, context: SetupContext) => Bindings;
  ssrRender: (
    context: object,
    push: (chunk: string) => void,
    parent: null,
    attrs: object,
    props: Props,
    setup: object,
  ) => void;
};
let cleanup: (() => void)[] = [];
function mount<Props extends object, Bindings extends object>(
  component: unknown,
  props: Props,
  onDirty = vi.fn(),
) {
  const panel = component as SfcSetup<Props, Bindings>;
  let bindings!: Bindings;
  const app = createApp(
    defineComponent({
      emits: ["dirty"],
      setup(_props, context) {
        bindings = panel.setup(props, context as SetupContext);
        return () => null;
      },
    }),
    { onDirty },
  ).use(i18n);
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.mount({});
  cleanup.push(() => app.unmount());
  function text() {
    let html = "";
    panel.ssrRender(
      {},
      (chunk) => (html += chunk),
      null,
      {},
      props,
      proxyRefs(bindings),
    );
    return html;
  }
  return { bindings, text };
}
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function input(value: string) {
  return { target: { value } } as unknown as Event;
}
beforeEach(() => {
  imported.mockReset();
  admin.mockReset();
  routePush.mockReset();
  i18n.global.locale.value = "en";
  isOffline.value = false;
  access.allowed.value = true;
});
afterEach(() => {
  cleanup.forEach((unmount) => unmount());
  cleanup = [];
  i18n.global.locale.value = "de";
  isOffline.value = false;
});

const mapped = (id: number, name: string) => ({
  status: "RESOLVED" as const,
  candidates: [{ id, name }],
});
const candidate = {
  status: "UNRESOLVED" as const,
  candidates: [{ id: 108, name: "Rice" }],
};
function importFixture(): PortableRecipe {
  const document = adaptiveTemplate("en");
  document.stepDetails![0]!.readyWhen = "Tender.";
  document.stepDetails![0]!.commonMistakes = "Do not scorch.";
  document.variants![0]!.stepDetails = [
    {
      stepIndex: 0,
      details: "Use a clean pan.",
      beginner: "Stir gently.",
      readyWhen: "Everything is hot.",
      commonMistakes: "Do not stick.",
    },
  ];
  document.variants!.push({
    kind: "vegetarian",
    ingredients: [{ name: "Egg" }],
    steps: ["Cook the egg."],
  });
  return JSON.parse(JSON.stringify(document)) as PortableRecipe;
}
function preview(recipe: PortableRecipe, ready = false): RecipePreview {
  return {
    recipe,
    ready,
    mappings: [ready ? mapped(108, "Rice") : candidate, mapped(1, "Tomato")],
    variantMappings: [
      {
        kind: "vegan",
        mappings: [
          ready ? mapped(108, "Rice") : candidate,
          mapped(1, "Tomato"),
        ],
      },
      { kind: "vegetarian", mappings: [mapped(71, "Egg")] },
    ],
  };
}
type ImportBindings = {
  raw: Ref<string>;
  preview: Ref<RecipePreview | null>;
  busy: Ref<boolean>;
  error: Ref<string>;
  reviewed: Ref<boolean>;
  readFile: (event: Event) => Promise<void>;
  resolve: () => Promise<void>;
  map: (index: number, event: Event) => Promise<void>;
  mapVariant: (
    kind: "vegan" | "vegetarian",
    index: number,
    event: Event,
  ) => Promise<void>;
  save: () => Promise<void>;
};

describe("adaptive recipe import", () => {
  it("reviews both schemas and variants, remaps separately, and saves only after explicit review", async () => {
    const { bindings, text } = mount<object, ImportBindings>(
      RecipeImportPanel,
      {},
    );
    expect(text()).toContain("/schemas/recipe/v1.json");
    expect(text()).toContain("/schemas/recipe/v1.1.json");
    await bindings.map(0, input(""));
    await bindings.mapVariant("vegan", 0, input(""));
    await bindings.save();
    expect(imported).not.toHaveBeenCalled();

    bindings.raw.value = "{invalid";
    await bindings.resolve();
    expect(text()).toContain("The JSON file is invalid or too large.");
    expect(imported).not.toHaveBeenCalled();
    const document = importFixture();
    bindings.raw.value = JSON.stringify(document);
    const first = pending<never>();
    imported.mockReturnValueOnce(first.promise);
    const resolving = bindings.resolve();
    expect(bindings.busy.value).toBe(true);
    first.resolve(ok(preview(document)));
    await resolving;
    expect(text()).toContain("Rice with tomatoes");
    expect(text()).toContain("Vegan");
    expect(text()).toContain("Vegetarian");
    expect(text()).toContain("Tender.");
    expect(text()).toContain("Use a clean pan.");
    expect(text()).toContain("Do not stick.");
    expect(text()).toContain("Unmatched");
    expect(text()).not.toContain("I have reviewed the ingredients and steps.");
    await bindings.save();
    expect(imported).toHaveBeenCalledOnce();

    // Baseline and variant selections must not mutate each other.
    const withBase = structuredClone(document);
    withBase.ingredients[0]!.ingredientId = 108;
    imported.mockResolvedValueOnce(ok(preview(withBase)));
    await bindings.map(0, input("108"));
    expect(imported).toHaveBeenLastCalledWith(
      "post",
      "/v1/recipe-imports/preview",
      {
        body: withBase,
      },
    );
    if (withBase.schemaVersion !== "1.1")
      throw new Error("Expected extended fixture");
    const complete = structuredClone(withBase);
    complete.variants![0]!.ingredients[0]!.ingredientId = 108;
    imported.mockResolvedValueOnce(ok(preview(complete, true)));
    await bindings.mapVariant("vegan", 0, input("108"));
    expect(imported).toHaveBeenLastCalledWith(
      "post",
      "/v1/recipe-imports/preview",
      {
        body: complete,
      },
    );
    expect(text()).toContain("I have reviewed the ingredients and steps.");
    await bindings.save();
    expect(imported).toHaveBeenCalledTimes(3);

    bindings.reviewed.value = true;
    isOffline.value = true;
    await bindings.save();
    expect(imported).toHaveBeenCalledTimes(3);
    isOffline.value = false;
    imported.mockResolvedValueOnce(unavailable);
    await bindings.save();
    const firstSave = imported.mock.calls.at(-1);
    expect(firstSave?.[1]).toBe("/v1/recipe-imports");
    expect(firstSave?.[2]).toMatchObject({
      body: { requestId: expect.any(String), recipe: complete },
    });
    expect(bindings.error.value).not.toBe("");
    expect(routePush).not.toHaveBeenCalled();
    imported.mockResolvedValueOnce(ok({ id: 19 }));
    await bindings.save();
    expect(imported.mock.calls.at(-1)).toEqual(firstSave);
    expect(routePush).toHaveBeenCalledWith({
      name: "recipe",
      params: { id: 19 },
    });
  });

  it("rejects oversized or unreadable files and ignores outdated asynchronous preview results", async () => {
    const { bindings, text } = mount<object, ImportBindings>(
      RecipeImportPanel,
      {},
    );
    const file = (size: number, read: () => Promise<string>) => {
      const target = { files: [{ size, text: read }], value: "fixture.json" };
      return { event: { target } as unknown as Event, target };
    };
    const oversized = file(256 * 1024 + 1, vi.fn());
    await bindings.readFile(oversized.event);
    expect(oversized.target.value).toBe("");
    expect(text()).toContain("The JSON file is invalid or too large.");
    await bindings.readFile(
      file(1, () => Promise.reject(new Error("unreadable"))).event,
    );
    expect(bindings.error.value).not.toBe("");
    const document = importFixture();
    await bindings.readFile(
      file(100, async () => JSON.stringify(document)).event,
    );
    expect(JSON.parse(bindings.raw.value)).toEqual(document);

    imported.mockResolvedValueOnce(unavailable);
    await bindings.resolve();
    expect(bindings.preview.value).toBeNull();
    expect(bindings.error.value).not.toBe("");
    const reply = pending<never>();
    imported.mockReturnValueOnce(reply.promise);
    const resolving = bindings.resolve();
    sessionRevision.value++;
    reply.resolve(ok(preview(document, true)));
    await resolving;
    expect(bindings.raw.value).toBe("");
    expect(bindings.preview.value).toBeNull();
    expect(bindings.reviewed.value).toBe(false);
    expect(bindings.busy.value).toBe(false);
    expect(routePush).not.toHaveBeenCalled();

    const delayedRead = pending<string>();
    const reading = bindings.readFile(
      file(100, () => delayedRead.promise).event,
    );
    sessionRevision.value++;
    delayedRead.resolve(JSON.stringify(document));
    await reading;
    expect(bindings.raw.value).toBe("");
  });
});

type LayoutBindings = {
  policy: Ref<{ layout: CookingLayout; revision: number } | null>;
  selection: Ref<CookingLayout>;
  busy: Ref<boolean>;
  load: () => Promise<void>;
  save: () => Promise<void>;
};
describe("layout administration", () => {
  it("loads the current revision, blocks duplicate writes, reports failures and reloads", async () => {
    admin.mockResolvedValueOnce(ok({ layout: "ACCORDION", revision: 1 }));
    const { bindings, text } = mount<object, LayoutBindings>(
      AdminCookingLayoutPanel,
      {},
    );
    await settle();
    expect(text()).toContain("Cooking view");
    expect(text()).toContain("Expandable help");
    expect(text()).toContain("Guided learning");
    await bindings.save();
    expect(admin).toHaveBeenCalledOnce();
    bindings.selection.value = "TABS";
    expect(text()).toContain("Select the detail level directly.");
    const reply = pending<never>();
    admin.mockReturnValueOnce(reply.promise);
    const saving = bindings.save();
    expect(bindings.busy.value).toBe(true);
    await bindings.save();
    expect(admin).toHaveBeenCalledTimes(2);
    expect(admin).toHaveBeenLastCalledWith("put", "/admin/cooking-layout", {
      body: { layout: "TABS", revision: 1 },
    });
    reply.resolve(ok({ layout: "TABS", revision: 2 }));
    await saving;
    expect(text()).toContain("Cooking layout saved.");
    expect(bindings.policy.value?.revision).toBe(2);

    bindings.selection.value = "GUIDED";
    admin.mockResolvedValueOnce(unavailable);
    await bindings.save();
    expect(text()).toContain("The setting could not be saved.");
    admin.mockResolvedValueOnce(ok({ layout: "GUIDED", revision: 3 }));
    await bindings.load();
    expect(bindings.selection.value).toBe("GUIDED");
    expect(text()).toContain("Step through increasing or decreasing guidance.");
    isOffline.value = true;
    expect(bindings.policy.value).toBeNull();
    await bindings.save();
    expect(admin).toHaveBeenCalledTimes(4);
  });

  it("does not render a policy after access loss, including late replies", async () => {
    const reply = pending<never>();
    admin.mockReturnValueOnce(reply.promise);
    const { bindings, text } = mount<object, LayoutBindings>(
      AdminCookingLayoutPanel,
      {},
    );
    access.allowed.value = false;
    reply.resolve(ok({ layout: "TABS", revision: 1 }));
    await settle();
    expect(bindings.policy.value).toBeNull();
    expect(text()).not.toContain("Cooking view");
    await bindings.load();
    await bindings.save();
    expect(admin).toHaveBeenCalledOnce();
    admin.mockResolvedValueOnce(unavailable);
    access.allowed.value = true;
    await settle();
    expect(bindings.policy.value).toBeNull();
  });
});

type EditorBindings = {
  draft: Ref<CookingContent>;
  kind: Ref<VariantKind>;
  index: Ref<number>;
  dirty: Ref<boolean>;
  addVariant: (kind: "vegetarian" | "vegan") => void;
  removeVariant: () => void;
  setText: (
    field: "details" | "beginner" | "readyWhen" | "commonMistakes",
    event: Event,
  ) => void;
  setDuration: (event: Event) => void;
  setHeat: (event: Event) => void;
  changeSteps: (event: Event) => void;
  refuseIngredient: (ingredient: {
    id: number;
    name: string;
  }) => string | undefined;
  addIngredient: (ingredient: { id: number; name: string }) => void;
  cancel: () => void;
  saveChanges: () => Promise<void>;
};
const baseRecipe: Recipe = {
  id: 8,
  name: "Test rice",
  ingredients: [{ ingredientId: 108, name: "Rice", quantity: "100 g" }],
  instructions: "Cook rice.\nServe.",
  servings: 2,
  preparationMinutes: 10,
};
type EditorProps = {
  recipe: Recipe;
  saving: boolean;
  save: (change: Partial<RecipeInput>) => Promise<SaveResult>;
};
describe("adaptive recipe editing", () => {
  it("keeps details separate by variant and step, saves authored ingredients, resets stale help and cancels drafts", async () => {
    const save = vi.fn<EditorProps["save"]>(async (change) => ({
      kind: "saved",
      recipe: { ...baseRecipe, cooking: change.cooking },
    }));
    const props = reactive<EditorProps>({
      recipe: structuredClone(baseRecipe),
      saving: false,
      save,
    });
    const onDirty = vi.fn();
    const { bindings, text } = mount<EditorProps, EditorBindings>(
      AdaptiveRecipeEditor,
      props,
      onDirty,
    );
    expect(text()).toContain("Edit cooking details and recipe variants");
    bindings.setText("details", input("Cook gently."));
    bindings.setDuration(input("8"));
    bindings.setHeat(input("low"));
    bindings.setText("beginner", input("Keep the lid on."));
    await settle();
    expect(bindings.dirty.value).toBe(true);
    expect(onDirty).toHaveBeenCalledWith(true);
    expect(bindings.draft.value.stepDetails).toEqual([
      {
        stepIndex: 0,
        details: "Cook gently.",
        durationMinutes: 8,
        heat: "low",
        beginner: "Keep the lid on.",
      },
    ]);
    bindings.setText("beginner", input(""));
    bindings.setDuration(input(""));
    bindings.setHeat(input(""));
    expect(bindings.draft.value.stepDetails).toEqual([
      { stepIndex: 0, details: "Cook gently." },
    ]);
    bindings.addVariant("vegan");
    await settle();
    const vegan = bindings.draft.value.variants![0]!;
    expect(vegan.kind).toBe("vegan");
    expect(vegan.ingredients).toEqual(baseRecipe.ingredients);
    expect(vegan.steps).toEqual(["Cook rice.", "Serve."]);
    expect(bindings.refuseIngredient({ id: 108, name: "Rice" })).toContain(
      "already added",
    );
    bindings.addIngredient({ id: 108, name: "Rice" });
    bindings.addIngredient({ id: 1, name: "Tomato" });
    expect(vegan.ingredients.map((line) => line.ingredientId)).toEqual([
      108, 1,
    ]);
    expect(bindings.refuseIngredient({ id: 71, name: "Egg" })).toBeUndefined();
    bindings.index.value = 1;
    bindings.setText("readyWhen", input("Hot."));
    expect(vegan.stepDetails).toEqual([{ stepIndex: 1, readyWhen: "Hot." }]);
    bindings.changeSteps(input("Boil rice.\nAdd tomato."));
    expect(vegan.steps).toEqual(["Boil rice.", "Add tomato."]);
    expect(vegan.stepDetails).toBeUndefined();
    expect(bindings.index.value).toBe(0);
    vegan.servings = null;
    vegan.preparationMinutes = null;
    bindings.addVariant("vegetarian");
    await settle();
    bindings.removeVariant();
    expect(bindings.draft.value.variants!.map((v) => v.kind)).toEqual([
      "vegan",
    ]);
    await bindings.saveChanges();
    expect(save).toHaveBeenCalledWith({
      cooking: expect.objectContaining({
        stepDetails: [{ stepIndex: 0, details: "Cook gently." }],
        variants: [
          expect.objectContaining({
            kind: "vegan",
            servings: null,
            preparationMinutes: null,
            steps: ["Boil rice.", "Add tomato."],
            ingredients: [
              { ingredientId: 108, name: "Rice", quantity: "100 g" },
              { ingredientId: 1, name: "Tomato", quantity: null },
            ],
          }),
        ],
      }),
    });
    expect(baseRecipe.cooking).toBeUndefined();
    expect(onDirty).toHaveBeenCalledWith(false);
    bindings.cancel();
    expect(bindings.kind.value).toBe("original");
    expect(bindings.draft.value).toEqual({});
    expect(bindings.dirty.value).toBe(false);
  });

  it("keeps an unsaved draft and shows a meaningful error when saving fails", async () => {
    const save = vi.fn<EditorProps["save"]>(async () => ({
      kind: "otherAccount",
    }));
    const { bindings, text } = mount<EditorProps, EditorBindings>(
      AdaptiveRecipeEditor,
      {
        recipe: structuredClone(baseRecipe),
        saving: false,
        save,
      },
    );
    bindings.setText("commonMistakes", input("Do not burn."));
    await bindings.saveChanges();
    expect(text()).toContain("Action unavailable. Please try again.");
    expect(bindings.draft.value.stepDetails).toEqual([
      { stepIndex: 0, commonMistakes: "Do not burn." },
    ]);
    expect(bindings.dirty.value).toBe(true);
    bindings.cancel();
    expect(text()).not.toContain("Action unavailable.");
  });
});

type HelpBindings = { level: Ref<number>; move: (delta: number) => void };
describe("adaptive help levels", () => {
  it.each(["ACCORDION", "TABS", "GUIDED"] as const)(
    "offers compact then details then beginner help with %s",
    (layout) => {
      const props = reactive<{ detail: StepDetail; layout: CookingLayout }>({
        layout,
        detail: {
          stepIndex: 0,
          details: "Cook gently.",
          beginner: "Stir.",
          readyWhen: "Tender.",
          commonMistakes: "Do not scorch.",
          durationMinutes: 8,
          heat: "medium-high",
        },
      });
      const { bindings, text } = mount<typeof props, HelpBindings>(
        AdaptiveStepHelp,
        props,
      );
      expect(text()).toContain('data-cooking-level="1"');
      expect(text()).not.toContain("Cook gently.");
      if (layout === "GUIDED") bindings.move(1);
      else bindings.level.value = 2;
      expect(text()).toContain("Cook gently.");
      expect(text()).toContain("Duration: 8 min");
      expect(text()).toContain("Medium high");
      if (layout === "GUIDED") bindings.move(1);
      else bindings.level.value = 3;
      expect(text()).toContain("Stir.");
      expect(text()).toContain("Tender.");
      expect(text()).toContain("Do not scorch.");
      bindings.move(-1);
      expect(text()).not.toContain("Stir.");
    },
  );
});

describe("read-only cooking layout", () => {
  it("only requests an enabled signed-in view, falls back on denial, and ignores stale reads", async () => {
    resetSession();
    confirmAccount("fixture@example.invalid", null, "42");
    const enabled = ref(false);
    let view!: ReturnType<typeof useCookingLayout>;
    const app = createApp(
      defineComponent({
        setup() {
          view = useCookingLayout(enabled);
          return () => null;
        },
      }),
    );
    app.mount({});
    cleanup.push(() => {
      app.unmount();
      resetSession();
    });
    expect(admin).not.toHaveBeenCalled();
    expect(view.layout.value).toBe("ACCORDION");
    expect(view.available.value).toBe(false);
    admin.mockResolvedValueOnce(ok({ layout: "GUIDED", revision: 1 }));
    enabled.value = true;
    await settle();
    expect(view.layout.value).toBe("GUIDED");
    expect(view.available.value).toBe(true);
    admin.mockResolvedValueOnce(unavailable);
    await view.refresh();
    expect(view.layout.value).toBe("ACCORDION");
    expect(view.available.value).toBe(false);

    const reply = pending<never>();
    admin.mockReturnValueOnce(reply.promise);
    const loading = view.refresh();
    enabled.value = false;
    reply.resolve(ok({ layout: "TABS", revision: 2 }));
    await loading;
    expect(view.layout.value).toBe("ACCORDION");
    expect(view.available.value).toBe(false);

    admin.mockResolvedValueOnce(ok({ layout: "TABS", revision: 3 }));
    enabled.value = true;
    await settle();
    expect(view.layout.value).toBe("TABS");
    isOffline.value = true;
    expect(view.layout.value).toBe("ACCORDION");
    expect(view.available.value).toBe(false);
    // Loss of session cannot restore a previous staging policy.
    resetSession();
    isOffline.value = false;
    await view.refresh();
    expect(view.available.value).toBe(false);
    expect(admin).toHaveBeenCalledTimes(4);
  });
});

describe("both downloadable portable formats", () => {
  it("downloads exact JSON before revoking its temporary browser URL", async () => {
    vi.useFakeTimers();
    const createUrl = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:fixture");
    const revokeUrl = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const anchor = { href: "", download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: vi.fn(() => anchor) });
    try {
      for (const recipe of [portableTemplate("de"), adaptiveTemplate("en")]) {
        downloadPortableRecipe(recipe);
        const blob = createUrl.mock.calls.at(-1)![0] as Blob;
        expect(blob.type).toBe("application/json");
        expect(JSON.parse(await blob.text())).toEqual(recipe);
        expect(anchor.download).toBe("jausi-recipe.json");
        expect(anchor.href).toBe("blob:fixture");
      }
      expect(anchor.click).toHaveBeenCalledTimes(2);
      expect(revokeUrl).not.toHaveBeenCalled();
      vi.runOnlyPendingTimers();
      expect(revokeUrl).toHaveBeenCalledTimes(2);
      expect(revokeUrl).toHaveBeenCalledWith("blob:fixture");
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      createUrl.mockRestore();
      revokeUrl.mockRestore();
    }
  });
});

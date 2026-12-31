import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  getCurrentInstance,
  nextTick,
  proxyRefs,
  reactive,
  ssrContextKey,
  type ComputedRef,
  type Ref,
  type SetupContext,
} from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import { i18n } from "../../i18n";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../../account/useSession";
import { request, isOffline } from "../../api/client";
import type {
  ShoppingCategory,
  ShoppingItem,
  ShoppingItemEdit,
  ShoppingItemInput,
  ShoppingUnit,
} from "../../shopping/types";
import type { CookingRecipe } from "../../recipes/cookingRecipe";
import ShoppingRow from "./ShoppingRow.vue";
import ManualShoppingItem from "./ManualShoppingItem.vue";
import RecipeShoppingAction from "./RecipeShoppingAction.vue";
import CookingMode from "../recipes/CookingMode.vue";

vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  request: vi.fn(),
}));

const api = vi.mocked(request);
const ok = (data: unknown) => ({ ok: true, data }) as never;
const cleanup: (() => void)[] = [];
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

/** Exercise the real component lifecycle, setup handlers and compiled SSR view.
 * This intentionally follows the administration component unit-test pattern;
 * pointer/layout behavior belongs to browser acceptance. */
function mountModel<P extends object, B extends object>(
  component: unknown,
  initial: P,
) {
  const panel = component as {
    setup: (props: P, context: SetupContext) => B;
    ssrRender: (
      context: object,
      push: (chunk: unknown) => void,
      parent: unknown,
      attrs: object,
      props: P,
      setup: object,
    ) => void;
  };
  const props = reactive(initial) as P;
  const emit = vi.fn();
  let bindings!: B;
  let parent: unknown;
  const app = createApp(
    defineComponent({
      setup(_, context) {
        parent = getCurrentInstance();
        bindings = panel.setup(props, { ...context, emit });
        return () => null;
      },
    }),
  );
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.use(i18n);
  const componentStub = defineComponent({ render: () => null });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "archive", component: componentStub },
      { path: "/shopping", name: "shopping", component: componentStub },
    ],
  });
  app.use(router);
  app.mount({});
  cleanup.push(() => app.unmount());
  function flatten(value: unknown): string {
    return Array.isArray(value)
      ? value.map(flatten).join("")
      : typeof value === "string"
        ? value
        : "";
  }
  function html() {
    let result = "";
    panel.ssrRender(
      {},
      (chunk) => {
        result += flatten(chunk);
      },
      parent,
      {},
      props,
      proxyRefs(bindings),
    );
    return result;
  }
  return { props, bindings, emit, html };
}
beforeEach(() => {
  resetSession();
  confirmAccount("cook@example.test", null, "42");
  isOffline.value = false;
  i18n.global.locale.value = "en";
  api.mockReset();
});
afterEach(() => {
  cleanup.splice(0).forEach((unmount) => unmount());
  resetSession();
  isOffline.value = false;
  i18n.global.locale.value = "de";
});
const flour: ShoppingItem = {
  id: 21,
  ingredientId: 119,
  name: "Flour",
  category: "PANTRY",
  quantityText: null,
  amount: 750,
  unit: "G",
  stockAmount: 200,
  packSize: 1000,
  missingAmount: 550,
  packages: 1,
  checked: false,
};
type RowProps = {
  item: ShoppingItem;
  disabled: boolean;
  favorite?: boolean;
  favoritesReady?: boolean;
};
type RowBindings = {
  editing: Ref<boolean>;
  removing: Ref<boolean>;
  draft: {
    category: ShoppingCategory;
    amount: string;
    unit: ShoppingUnit;
    quantityText: string;
    stock: string;
    pack: string;
  };
  body: ComputedRef<ShoppingItemEdit | null>;
  startEdit: () => void;
  reset: () => void;
  unitChanged: () => void;
  save: () => void;
};
describe("shopping item row", () => {
  it("offers a labelled star only after favorites are loaded, with an explicit pressed state", () => {
    const row = mountModel<RowProps, RowBindings>(ShoppingRow, {
      item: flour,
      disabled: false,
      favoritesReady: false,
      favorite: false,
    });
    expect(row.html()).not.toContain("Save Flour as a favorite");
    row.props.favoritesReady = true;
    expect(row.html()).toContain("Save Flour as a favorite");
    expect(row.html()).toContain('aria-pressed="false"');
    row.props.favorite = true;
    expect(row.html()).toContain("Remove Flour from favorites");
    expect(row.html()).toContain('aria-pressed="true"');
    row.props.disabled = true;
    expect(row.html()).toMatch(/shopping-star[^>]*disabled/);
  });

  it("shows packs and stock, validates the edit, and emits canonical numeric values", () => {
    const row = mountModel<RowProps, RowBindings>(ShoppingRow, {
      item: flour,
      disabled: false,
    });
    expect(row.html()).toContain("1 × 1 kg pack");
    expect(row.html()).toContain("Needed: 750 g · At home: 200 g");
    expect(row.html()).toContain('aria-checked="false"');
    row.bindings.startEdit();
    expect(row.html()).toContain("Total amount needed");
    expect(row.bindings.draft.stock).toBe("200");
    row.bindings.draft.amount = "0,75";
    row.bindings.draft.unit = "KG";
    row.bindings.unitChanged();
    expect(row.bindings.draft.stock).toBe("");
    expect(row.bindings.draft.pack).toBe("");
    row.bindings.draft.stock = "0,2";
    row.bindings.draft.pack = "1";
    row.bindings.save();
    expect(row.emit).toHaveBeenLastCalledWith(
      "edit",
      expect.objectContaining({
        amount: 0.75,
        unit: "KG",
        stockAmount: 0.2,
        packSize: 1,
      }),
    );
    row.bindings.draft.stock = "negative";
    expect(row.bindings.body.value).toBeNull();
    expect(row.html()).toContain("Enter a valid quantity");
    row.bindings.save();
    expect(row.emit).toHaveBeenCalledTimes(1);
    row.bindings.removing.value = true;
    expect(row.html()).toContain("Remove this item?");
    row.bindings.reset();
    expect(row.html()).not.toContain("Remove this item?");
  });
  it("preserves free-text quantities and never emits a write for disabled rows", () => {
    const item = {
      ...flour,
      amount: null,
      unit: null,
      stockAmount: null,
      packSize: null,
      missingAmount: null,
      packages: null,
      quantityText: "one bottle",
      checked: true,
    };
    const row = mountModel<RowProps, RowBindings>(ShoppingRow, {
      item,
      disabled: false,
    });
    expect(row.html()).toContain("one bottle");
    expect(row.html()).toContain('aria-checked="true"');
    row.bindings.startEdit();
    row.bindings.draft.quantityText = "two bottles";
    row.bindings.save();
    expect(row.emit).toHaveBeenLastCalledWith(
      "edit",
      expect.objectContaining({
        amount: null,
        quantityText: "two bottles",
        checked: true,
      }),
    );
    row.props.disabled = true;
    row.bindings.save();
    expect(row.emit).toHaveBeenCalledTimes(1);
    row.props.item = { ...flour, missingAmount: 0 };
    expect(row.bindings.editing.value).toBe(false);
    expect(row.html()).toContain("Enough in stock");
  });
});

type ManualProps = {
  disabled: boolean;
  add: (item: ShoppingItemInput) => Promise<boolean>;
};
type ManualBindings = {
  name: Ref<string>;
  quantity: Ref<string>;
  category: Ref<ShoppingCategory>;
  ingredient: Ref<{ id: number; name: string } | null>;
  choosing: Ref<boolean>;
  select: (ingredient: { id: number; name: string }) => void;
  submit: () => Promise<void>;
};
describe("manual shopping items", () => {
  it("adds free text and categorized quantities without creating catalog ingredients", async () => {
    const add = vi.fn<(item: ShoppingItemInput) => Promise<boolean>>(
      async () => true,
    );
    const form = mountModel<ManualProps, ManualBindings>(ManualShoppingItem, {
      disabled: false,
      add,
    });
    expect(form.html()).toContain("Add an item");
    await form.bindings.submit();
    expect(add).not.toHaveBeenCalled();
    form.bindings.name.value = "  Detergent ";
    form.bindings.quantity.value = "one bottle";
    form.bindings.category.value = "HOUSEHOLD";
    await form.bindings.submit();
    expect(add).toHaveBeenLastCalledWith({
      name: "Detergent",
      quantityText: "one bottle",
      category: "HOUSEHOLD",
    });
    expect(form.bindings.name.value).toBe("");
    form.bindings.name.value = "Apples";
    form.bindings.quantity.value = "1,5 kg";
    await form.bindings.submit();
    expect(add).toHaveBeenLastCalledWith({
      name: "Apples",
      amount: 1.5,
      unit: "KG",
      category: "OTHER",
    });
  });
  it("chooses a canonical catalog item and keeps unsuccessful drafts for retry", async () => {
    const add = vi.fn<(item: ShoppingItemInput) => Promise<boolean>>(
      async () => false,
    );
    const form = mountModel<ManualProps, ManualBindings>(ManualShoppingItem, {
      disabled: false,
      add,
    });
    form.bindings.choosing.value = true;
    expect(form.html()).toContain("Find an ingredient");
    form.bindings.select({ id: 119, name: "Flour" });
    await nextTick();
    form.bindings.quantity.value = "250 g";
    await form.bindings.submit();
    expect(add).toHaveBeenCalledWith({
      ingredientId: 119,
      amount: 250,
      unit: "G",
      category: "PANTRY",
      packSize: 1000,
    });
    expect(form.bindings.name.value).toBe("Flour");
    form.bindings.name.value = "Different flour";
    await nextTick();
    expect(form.bindings.ingredient.value).toBeNull();
    form.props.disabled = true;
    form.bindings.select({ id: 1, name: "Apple" });
    await form.bindings.submit();
    expect(add).toHaveBeenCalledTimes(1);
  });
});

type CookProps = {
  recipe: CookingRecipe;
  missingIds: Set<number> | null;
  compact: boolean;
  autoStart?: boolean;
};
type CookBindings = {
  open: Ref<boolean>;
  active: Ref<number>;
  completed: Ref<number[]>;
  start: () => void;
  close: () => Promise<void>;
  navigate: (tab: "overview" | "ingredients" | "steps") => void;
  choose: (index: number) => void;
  toggleStep: () => void;
  restart: () => void;
};
const recipe: CookingRecipe = {
  id: "starter-flour",
  name: "Dough",
  instructions: "Mix.\nBake.",
  summary: "Simple dough",
  ingredients: [{ ingredientId: 119, name: "Flour", quantity: "250 g" }],
  preparationMinutes: 20,
  servings: 2,
};
describe("guided cooking component", () => {
  it("opens the first step directly from the cooking hub, with no writes", () => {
    const cooking = mountModel<CookProps, CookBindings>(CookingMode, {
      recipe,
      missingIds: null,
      compact: false,
      autoStart: true,
    });
    expect(cooking.bindings.open.value).toBe(true);
    expect(cooking.html()).toContain("Step 1 of 2");
    expect(api).not.toHaveBeenCalled();
  });
  it("focuses steps, supports corrections and displays ingredients without modifying pantry", async () => {
    const cooking = mountModel<CookProps, CookBindings>(CookingMode, {
      recipe,
      missingIds: new Set([119]),
      compact: true,
    });
    expect(cooking.html()).toContain("Start cooking");
    cooking.bindings.start();
    expect(cooking.html()).toContain("Step 1 of 2");
    expect(cooking.html()).toContain("Mix.");
    cooking.bindings.toggleStep();
    expect(cooking.html()).toContain("Step 2 of 2");
    cooking.bindings.toggleStep();
    expect(cooking.html()).toContain("All steps complete!");
    cooking.bindings.choose(0);
    cooking.bindings.toggleStep();
    expect(cooking.bindings.completed.value).toEqual([1]);
    cooking.bindings.navigate("ingredients");
    expect(cooking.html()).toContain("Missing from pantry");
    expect(cooking.html()).toContain("250 g");
    cooking.bindings.navigate("overview");
    expect(cooking.html()).toContain("Simple dough");
    expect(cooking.html()).toContain("20 min");
    cooking.bindings.restart();
    expect(cooking.bindings.completed.value).toEqual([]);
    await cooking.bindings.close();
    expect(cooking.bindings.open.value).toBe(false);
    expect(api).not.toHaveBeenCalled();
  });
  it("clears ephemeral progress on identity/recipe changes and handles no steps", async () => {
    const cooking = mountModel<CookProps, CookBindings>(CookingMode, {
      recipe,
      missingIds: null,
      compact: false,
    });
    cooking.bindings.start();
    cooking.bindings.toggleStep();
    sessionRevision.value++;
    await nextTick();
    expect(cooking.bindings.open.value).toBe(false);
    expect(cooking.bindings.completed.value).toEqual([]);
    cooking.props.recipe = { ...recipe, id: "empty", instructions: "" };
    await nextTick();
    cooking.bindings.start();
    expect(cooking.html()).toContain("No preparation steps are recorded");
    cooking.bindings.toggleStep();
    expect(cooking.bindings.completed.value).toEqual([]);
  });
});

type ActionProps = {
  ingredients: {
    ingredientId: number;
    name: string;
    quantity: string | null;
  }[];
  missingIds: Set<number> | null;
  enabled: boolean;
  compact: boolean;
};
type ActionBindings = {
  mode: Ref<"all" | "missing" | null>;
  sufficient: Ref<Set<number>>;
  quantities: Ref<Record<number, string>>;
  chooseId: Ref<number | "new">;
  success: Ref<number | null>;
  canSubmit: ComputedRef<boolean>;
  inputs: ComputedRef<ShoppingItemInput[]>;
  invalidStock: ComputedRef<boolean>;
  begin: (mode: "all" | "missing", event: MouseEvent) => Promise<void>;
  changeMode: (mode: "all" | "missing") => void;
  chooseStock: (id: number, status: "enough" | "missing" | "unknown") => void;
  stockStatus: (id: number) => "enough" | "missing" | "unknown";
  save: () => Promise<void>;
  close: () => Promise<void>;
};
const lines = [
  { ingredientId: 119, name: "Flour", quantity: "250 g" },
  { ingredientId: 71, name: "Eggs", quantity: "2 pieces" },
];
const shoppingSummary = {
  id: 1,
  name: "Dinner",
  itemCount: 0,
  checkedCount: 0,
};
const shoppingList = { id: 1, name: "Dinner", items: [] };
const trigger = () =>
  ({ currentTarget: { focus: vi.fn() } }) as unknown as MouseEvent;
describe("recipe-to-shopping action", () => {
  it("uses pantry hints as editable suggestions and keeps exact stock separate from total need", async () => {
    api.mockResolvedValueOnce(ok([shoppingSummary]));
    const action = mountModel<ActionProps, ActionBindings>(
      RecipeShoppingAction,
      {
        ingredients: lines,
        missingIds: new Set([119]),
        enabled: true,
        compact: false,
      },
    );
    expect(action.html()).toContain("Add to shopping list");
    expect(action.html()).toContain(
      'aria-label="Missing (1) – add to shopping list"',
    );
    expect(action.html()).toContain(">Missing (1)</span>");
    expect(action.html()).toContain(
      'aria-label="Add all ingredients to shopping list"',
    );
    await action.bindings.begin("missing", trigger());
    expect(action.html()).toContain(
      "Which ingredients do you already have enough of?",
    );
    expect(action.bindings.chooseId.value).toBe(1);
    expect(action.bindings.sufficient.value.size).toBe(0);
    // Presence alone cannot prove a sufficient quantity.
    expect(action.bindings.stockStatus(71)).toBe("unknown");
    expect(action.bindings.stockStatus(119)).toBe("missing");
    action.bindings.chooseStock(71, "enough");
    action.bindings.quantities.value[119] = "invalid";
    expect(action.bindings.invalidStock.value).toBe(true);
    expect(action.html()).toContain("Enter a valid quantity");
    expect(action.bindings.canSubmit.value).toBe(false);
    action.bindings.quantities.value[119] = "200";
    expect(action.bindings.inputs.value).toEqual([
      {
        ingredientId: 119,
        category: "PANTRY",
        amount: 250,
        unit: "G",
        packSize: 1000,
        stockAmount: 200,
      },
    ]);
    action.bindings.chooseStock(71, "unknown");
    expect(action.bindings.inputs.value).toHaveLength(2);
    action.bindings.chooseStock(71, "enough");
    api.mockResolvedValueOnce(ok(shoppingList));
    await action.bindings.save();
    expect(api).toHaveBeenLastCalledWith(
      "post",
      "/shopping-lists/{listId}/items",
      {
        params: { listId: 1 },
        body: {
          items: [
            {
              ingredientId: 119,
              category: "PANTRY",
              amount: 250,
              unit: "G",
              packSize: 1000,
              stockAmount: 200,
            },
          ],
        },
      },
    );
    expect(action.bindings.success.value).toBe(1);
    expect(action.bindings.mode.value).toBeNull();
  });
  it("creates one list before adding all ingredients; a failed add does not create duplicates", async () => {
    api.mockResolvedValueOnce(ok([]));
    const action = mountModel<ActionProps, ActionBindings>(
      RecipeShoppingAction,
      {
        ingredients: lines,
        missingIds: null,
        enabled: true,
        compact: true,
      },
    );
    expect(action.html()).toContain("Plan shopping");
    await action.bindings.begin("missing", trigger());
    expect(action.html()).toContain("Pantry matching is unavailable");
    action.bindings.changeMode("all");
    expect(action.html()).toContain("Plan the full recipe quantities");
    expect(action.html()).not.toContain("List name");
    expect(action.bindings.canSubmit.value).toBe(true);
    expect(action.bindings.inputs.value).toHaveLength(2);
    api.mockResolvedValueOnce(ok(shoppingList)).mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 409,
      error: { code: "CONFLICT", fields: [] },
    } as never);
    await action.bindings.save();
    expect(action.bindings.chooseId.value).toBe(1);
    expect(action.html()).toContain("The change could not be saved");
    api.mockResolvedValueOnce(ok(shoppingList));
    await action.bindings.save();
    const creates = api.mock.calls.filter(
      ([verb, path]) => verb === "post" && path === "/shopping-lists",
    );
    expect(creates).toHaveLength(1);
    expect(creates[0]?.[2]).toEqual({ body: { name: "Shopping list 1" } });
    expect(action.bindings.success.value).toBe(1);
    action.props.enabled = false;
    await nextTick();
    expect(action.bindings.success.value).toBeNull();
    expect(action.html()).not.toContain("Plan shopping");
    await action.bindings.close();
  });
  it("adds all ingredients immediately to the default list without a naming or confirmation dialogue", async () => {
    api
      .mockResolvedValueOnce(ok([shoppingSummary]))
      .mockResolvedValueOnce(ok(shoppingList));
    const action = mountModel<ActionProps, ActionBindings>(
      RecipeShoppingAction,
      {
        ingredients: lines,
        missingIds: null,
        compact: false,
        enabled: true,
      },
    );
    await action.bindings.begin("all", trigger());
    expect(api.mock.calls).toHaveLength(2);
    expect(api).toHaveBeenLastCalledWith(
      "post",
      "/shopping-lists/{listId}/items",
      {
        params: { listId: 1 },
        body: {
          items: expect.arrayContaining([
            expect.objectContaining({ ingredientId: 119 }),
            expect.objectContaining({ ingredientId: 71 }),
          ]),
        },
      },
    );
    expect(action.bindings.success.value).toBe(1);
    expect(action.bindings.mode.value).toBeNull();
  });
  it("creates a numbered list directly from Add all when no list exists", async () => {
    api
      .mockResolvedValueOnce(ok([]))
      .mockResolvedValueOnce(ok(shoppingList))
      .mockResolvedValueOnce(ok(shoppingList));
    const action = mountModel<ActionProps, ActionBindings>(
      RecipeShoppingAction,
      {
        ingredients: lines,
        missingIds: null,
        compact: true,
        enabled: true,
      },
    );
    await action.bindings.begin("all", trigger());
    expect(api.mock.calls).toHaveLength(3);
    expect(api.mock.calls[1]).toEqual([
      "post",
      "/shopping-lists",
      { body: { name: "Shopping list 1" } },
    ]);
    expect(action.bindings.success.value).toBe(1);
    expect(action.bindings.mode.value).toBeNull();
  });
  it("clears every account-specific review and success when the session revision changes", async () => {
    api.mockResolvedValueOnce(ok([shoppingSummary]));
    const action = mountModel<ActionProps, ActionBindings>(
      RecipeShoppingAction,
      {
        ingredients: lines,
        missingIds: null,
        compact: true,
        enabled: true,
      },
    );
    await action.bindings.begin("missing", trigger());
    action.bindings.chooseStock(71, "enough");
    action.bindings.quantities.value[119] = "100";
    sessionRevision.value++;
    await nextTick();
    expect(action.bindings.mode.value).toBeNull();
    expect(action.bindings.sufficient.value.size).toBe(0);
    expect(action.bindings.quantities.value).toEqual({});
    expect(action.bindings.chooseId.value).toBe("new");
    expect(action.bindings.success.value).toBeNull();
  });
});

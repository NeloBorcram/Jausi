import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  nextTick,
  reactive,
  ssrContextKey,
  type Ref,
  type ComputedRef,
  type SetupContext,
} from "vue";
import { createRouter, createMemoryHistory } from "vue-router";
import { i18n } from "../../i18n";
import { request, isOffline } from "../../api/client";
import {
  confirmAccount,
  resetSession,
  useSession,
} from "../../account/useSession";
import { starterRecipe } from "../../recipes/starterCatalog";
import {
  starterCopyInput,
  starterCopyScope,
  type StarterCopyMode,
} from "../../recipes/starterCopy";
import type { Recipe } from "../../recipes/types";
import type { CookingRecipe } from "../../recipes/cookingRecipe";
import StarterMealControls from "./StarterMealControls.vue";
import StarterCopyPreferencePanel from "../account/StarterCopyPreferencePanel.vue";

vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  request: vi.fn(),
}));
const api = vi.mocked(request);
const ok = (data: unknown) => ({ ok: true, data });
const notFound = { ok: false, kind: "error", status: 404 };
const rejected = { ok: false, kind: "error", status: 500 };
const actor = { accountId: "42", email: "cook@example.test", avatar: null };
const starter = starterRecipe("apple-oats", "en")!;
const edited: Recipe = {
  ...starterCopyInput(starter),
  id: 12,
  name: "My apple porridge",
  instructions: "Chop.\nCook.",
  servings: 3,
  preparationMinutes: 12,
  ingredients: starter.ingredients,
};
let remoteCopy: unknown;
let remotePreference: unknown;
let remoteSession: unknown;
let persistCopy: (body: unknown) => unknown | Promise<unknown>;
let persistPreference: (body: unknown) => unknown | Promise<unknown>;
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
// Mount the actual SFC setup/lifecycle and use its event handlers, as in the
// shopping/admin component tests. No browser binary or fake feature logic.
async function mountModel<B extends object, P extends object>(
  component: unknown,
  initial: P,
) {
  const props = reactive(initial) as P;
  const panel = component as { setup: (props: P, context: SetupContext) => B };
  let bindings!: B;
  const app = createApp(
    defineComponent({
      setup(_, context) {
        bindings = panel.setup(props, context);
        return () => null;
      },
    }),
  );
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.use(i18n);
  const stub = defineComponent({ render: () => null });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "archive", component: stub },
      { path: "/recipes/:id/edit", name: "recipe-edit", component: stub },
    ],
  });
  app.use(router);
  await router.push("/");
  app.mount({});
  cleanup.push(() => app.unmount());
  await settle();
  return { bindings, props, router };
}
async function settle() {
  for (let i = 0; i < 30; i++) await nextTick();
}
function deferred() {
  let finish!: (value: unknown) => void;
  const promise = new Promise((resolve) => (finish = resolve));
  return { promise, finish };
}
function writes(path: string) {
  return api.mock.calls.filter(
    ([method, endpoint]) => method === "put" && endpoint === path,
  );
}
type MealModel = {
  personal: Ref<Recipe | null>;
  servings: Ref<number>;
  meal: ComputedRef<CookingRecipe>;
  message: Ref<string>;
  question: Ref<boolean>;
  copyBusy: Ref<boolean>;
  actionBusy: Ref<boolean>;
  chosenId: Ref<string>;
  dialog: Ref<HTMLDialogElement | null>;
  saveOnceButton: Ref<HTMLButtonElement | null>;
  missingOnly: Ref<boolean>;
  missingIds: ComputedRef<Set<number> | null>;
  visibleIngredients: ComputedRef<Recipe["ingredients"]>;
  prepareMeal: () => Promise<boolean>;
  savePersonal: () => Promise<boolean>;
  editPersonal: () => Promise<void>;
  finishQuestion: (
    choice: "once" | "always" | "skip" | "never" | "cancel",
  ) => void;
};
const meal = (recipe = starter) =>
  mountModel<
    MealModel,
    {
      recipe: typeof starter;
      pantryIds: Set<number>;
      variantsEnabled: boolean;
      mealEnabled: boolean;
      canCopy: boolean;
    }
  >(StarterMealControls, {
    recipe,
    pantryIds: new Set([recipe.ingredients[0]!.ingredientId]),
    variantsEnabled: true,
    mealEnabled: true,
    canCopy: true,
  });
type PrefModel = {
  mode: Ref<StarterCopyMode | null>;
  selection: Ref<StarterCopyMode>;
  busy: Ref<boolean>;
  saved: Ref<boolean>;
  failed: Ref<boolean>;
  save: () => Promise<void>;
};
const preference = () =>
  mountModel<PrefModel, object>(StarterCopyPreferencePanel, {});
const COPY = "/recipes/starter/{starterKey}";
const PREF = "/account/starter-copy-preference";
beforeEach(() => {
  resetSession();
  confirmAccount(actor.email, null, actor.accountId);
  isOffline.value = false;
  i18n.global.locale.value = "en";
  remoteCopy = notFound;
  remotePreference = ok({ mode: "ASK" });
  remoteSession = ok(actor);
  persistCopy = () => ok(edited);
  persistPreference = (body) => (remotePreference = ok(body));
  vi.stubGlobal("document", { activeElement: { focus: vi.fn() } });
  api.mockReset();
  api.mockImplementation((async (
    method: string,
    path: string,
    options?: { body: unknown },
  ) => {
    if (method === "get" && path === "/session") return remoteSession;
    if (method === "get" && path === COPY) return remoteCopy;
    if (method === "get" && path === PREF) return remotePreference;
    if (method === "put" && path === COPY) return persistCopy(options?.body);
    if (method === "put" && path === PREF)
      return persistPreference(options?.body);
    if (method === "get" && path === "/auth/features")
      return ok({ developerPreview: false, preferenceWizard: false });
    throw new Error(`Unexpected request: ${method} ${path}`);
  }) as never);
});
afterEach(() => {
  cleanup.splice(0).forEach((unmount) => unmount());
  resetSession();
  isOffline.value = false;
  i18n.global.locale.value = "de";
  vi.unstubAllGlobals();
});
describe("private example recipe workflow", () => {
  it("loads an edited personal recipe, uses its servings, ingredients and id, and neither prompts nor duplicates", async () => {
    remoteCopy = ok(edited);
    const { bindings: model } = await meal();
    expect(model.personal.value).toEqual(edited);
    expect(model.servings.value).toBe(3);
    expect(model.meal.value.id).toBe(edited.id);
    expect(model.meal.value.name).toBe(edited.name);
    expect(await model.prepareMeal()).toBe(true);
    expect(await model.savePersonal()).toBe(true);
    expect(writes(COPY)).toHaveLength(0);
    expect(api.mock.calls.some(([, path]) => path === PREF)).toBe(false);
  });
  it("saves explicitly with original portions, retains the selected meal quantities and uses the personal edit route", async () => {
    const { bindings: model, router } = await meal();
    model.servings.value = 4;
    model.missingOnly.value = true;
    expect(model.visibleIngredients.value.length).toBeLessThan(
      starter.ingredients.length,
    );
    expect(await model.savePersonal()).toBe(true);
    expect(model.message.value).toBe("saved");
    expect(model.servings.value).toBe(4);
    expect(model.meal.value.servings).toBe(4);
    expect(writes(COPY)[0]?.[2]).toEqual({
      params: { starterKey: starter.id },
      body: starterCopyInput(starter),
    });
    await model.editPersonal();
    expect(router.currentRoute.value.fullPath).toBe("/recipes/12/edit");
    expect(writes(COPY)).toHaveLength(1);
  });
  it.each(["once", "always", "skip", "never", "cancel"] as const)(
    "asks for a first cooking/shopping choice (%s)",
    async (choice) => {
      const { bindings: model } = await meal();
      const showModal = vi.fn(),
        close = vi.fn(),
        focus = vi.fn();
      model.dialog.value = { showModal, close } as unknown as HTMLDialogElement;
      model.saveOnceButton.value = { focus } as unknown as HTMLButtonElement;
      const pending = model.prepareMeal();
      await settle();
      expect(model.question.value).toBe(true);
      expect(showModal).toHaveBeenCalledOnce();
      expect(focus).toHaveBeenCalledOnce();
      expect(await model.prepareMeal()).toBe(false);
      model.finishQuestion(choice);
      expect(await pending).toBe(choice !== "cancel");
      expect(model.question.value).toBe(false);
      expect(close).toHaveBeenCalledOnce();
      expect(model.actionBusy.value).toBe(false);
      expect(writes(COPY)).toHaveLength(
        choice === "always" || choice === "once" ? 1 : 0,
      );
      expect(writes(PREF)).toHaveLength(
        choice === "always" || choice === "never" ? 1 : 0,
      );
      if (choice === "always" || choice === "never")
        expect(writes(PREF)[0]?.[2]).toEqual({
          body: { mode: choice.toUpperCase() },
        });
    },
  );
  it.each(["ALWAYS", "NEVER"] as const)(
    "honors saved %s without another question",
    async (mode) => {
      remotePreference = ok({ mode });
      const { bindings: model } = await meal();
      expect(await model.prepareMeal()).toBe(true);
      expect(model.question.value).toBe(false);
      expect(writes(COPY)).toHaveLength(mode === "ALWAYS" ? 1 : 0);
    },
  );
  it("lets cooking continue if optional copy lookup fails", async () => {
    remoteCopy = rejected;
    const { bindings: model } = await meal();
    expect(await model.prepareMeal()).toBe(true);
    expect(model.message.value).toBe("failed");
    expect(writes(COPY)).toHaveLength(0);
  });
  it("lets cooking continue but reports failure if saved preference or copy fails", async () => {
    const { bindings: model } = await meal();
    remotePreference = rejected;
    expect(await model.prepareMeal()).toBe(true);
    expect(model.message.value).toBe("preferenceFailed");
    remotePreference = ok({ mode: "ALWAYS" });
    persistCopy = () => rejected;
    expect(await model.prepareMeal()).toBe(true);
    expect(model.message.value).toBe("failed");
    expect(model.personal.value).toBeNull();
  });
  it("still creates the requested copy if remembering the choice failed and reports the failure", async () => {
    persistPreference = () => rejected;
    const { bindings: model } = await meal();
    const pending = model.prepareMeal();
    await settle();
    model.finishQuestion("always");
    expect(await pending).toBe(true);
    expect(model.personal.value).toEqual(edited);
    expect(model.message.value).toBe("preferenceFailed");
  });
  it("blocks cross-tab identity change even with same email and doesn't run an outdated action", async () => {
    const { bindings: model } = await meal();
    remoteSession = ok({ ...actor, accountId: "87" });
    expect(await model.savePersonal()).toBe(false);
    expect(await model.prepareMeal()).toBe(false);
    expect(writes(COPY)).toHaveLength(0);
  });
  it("discards delayed copy after logout and prevents further actions", async () => {
    const { bindings: model, props } = await meal();
    const response = deferred();
    persistCopy = () => response.promise;
    const pending = model.savePersonal();
    await settle();
    expect(model.copyBusy.value).toBe(true);
    expect(await model.savePersonal()).toBe(false);
    resetSession();
    props.canCopy = false;
    response.finish(ok(edited));
    expect(await pending).toBe(false);
    expect(model.personal.value).toBeNull();
    expect(model.copyBusy.value).toBe(false);
    expect(await model.savePersonal()).toBe(false);
  });
  it("cancels the unanswered first-use choice on session switch", async () => {
    const { bindings: model } = await meal();
    const pending = model.prepareMeal();
    await settle();
    expect(model.question.value).toBe(true);
    resetSession();
    expect(await pending).toBe(false);
    expect(model.question.value).toBe(false);
    expect(writes(COPY)).toHaveLength(0);
  });
  it("looks up a chosen starter variant separately, clears existing copy and restores defaults when variants disabled", async () => {
    const base = starterRecipe("minced-meat-bolognese", "en")!;
    remoteCopy = ok(edited);
    const { bindings: model, props } = await meal(base);
    remoteCopy = notFound;
    model.chosenId.value = "lentil-bolognese";
    await settle();
    expect(model.personal.value).toBeNull();
    expect(model.meal.value.id).toBe("lentil-bolognese");
    expect(
      api.mock.calls.some(
        ([method, path, options]) =>
          method === "get" &&
          path === COPY &&
          (options as { params?: { starterKey?: string } })?.params
            ?.starterKey === "lentil-bolognese",
      ),
    ).toBe(true);
    props.variantsEnabled = false;
    await settle();
    expect(model.meal.value.id).toBe(base.id);
  });
});
describe("account choice and session boundary", () => {
  it("loads and saves the persistent mode, rejects an unsuccessful save and restores the previous saved mode", async () => {
    const { bindings: model } = await preference();
    expect(model.mode.value).toBe("ASK");
    model.selection.value = "ALWAYS";
    await model.save();
    expect(model.mode.value).toBe("ALWAYS");
    expect(model.saved.value).toBe(true);
    model.selection.value = "NEVER";
    persistPreference = () => rejected;
    await model.save();
    expect(model.failed.value).toBe(true);
    expect(model.saved.value).toBe(false);
    expect(model.mode.value).toBe("ALWAYS");
  });
  it("does not show a stale preference from previous session, and no preference writes while offline", async () => {
    const { bindings: model } = await preference();
    expect(model.mode.value).toBe("ASK");
    const response = deferred();
    persistPreference = () => response.promise;
    model.selection.value = "NEVER";
    const pending = model.save();
    await settle();
    expect(model.busy.value).toBe(true);
    isOffline.value = true;
    await settle();
    response.finish(ok({ mode: "NEVER" }));
    await pending;
    expect(model.mode.value).toBeNull();
    expect(model.saved.value).toBe(false);
    await model.save();
    expect(writes(PREF)).toHaveLength(1);
  });
  it("rejects malformed configuration and off-session proofs", async () => {
    remotePreference = ok({ mode: "NOT_A_MODE" });
    const { bindings: model } = await preference();
    expect(model.mode.value).toBeNull();
    const scope = starterCopyScope();
    expect(await scope.verify()).toBe(true);
    remoteSession = rejected;
    expect(await scope.verify()).toBe(false);
    isOffline.value = true;
    expect(await scope.verify()).toBe(false);
    isOffline.value = false;
    useSession().accountId.value = null;
    const legacy = starterCopyScope();
    remoteSession = ok({ email: actor.email });
    expect(await legacy.verify()).toBe(true);
    remoteSession = ok({ email: "stranger@example.test" });
    expect(await legacy.verify()).toBe(false);
  });
});

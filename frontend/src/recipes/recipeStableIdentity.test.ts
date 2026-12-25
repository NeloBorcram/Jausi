import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, ref } from "vue";
import {
  confirmAccount,
  resetSession,
  useSession,
} from "../account/useSession";
import { request } from "../api/client";
import {
  readRecipes,
  registerOfflineCleanup,
  saveRecipes,
  setOfflineStorage,
} from "../offline/offlineCache";
import { memoryStorage } from "../offline/testStorage";
import { TOMATENREIS, ok } from "./testData";
import { useRecipeForm } from "./useRecipeForm";
import { useSectionSave } from "./useSectionSave";

vi.mock("../api/client", async (original) => ({
  ...(await original<typeof import("../api/client")>()),
  request: vi.fn(),
}));
const api = vi.mocked(request),
  owner = "owner@example.org",
  updated = { ...TOMATENREIS, name: "Updated recipe" };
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
let stop = () => {};
function saver(kind: "whole" | "section"): () => Promise<unknown> {
  let save!: () => Promise<unknown>;
  const app = createApp(
    defineComponent({
      setup() {
        if (kind === "whole") {
          const form = useRecipeForm();
          form.name.value = updated.name;
          form.instructions.value = updated.instructions;
          form.addIngredient({ id: 108, name: "Reis" });
          save = () => form.save();
        } else {
          const sections = useSectionSave(
            TOMATENREIS.id,
            ref({ ...TOMATENREIS }),
            ref(true) as never,
          );
          save = () => sections.save({ name: updated.name });
        }
        return () => null;
      },
    }),
  );
  app.mount({});
  stop = () => app.unmount();
  return save;
}
beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { visibilityState: "visible" }),
  );
  api.mockReset();
  resetSession();
  registerOfflineCleanup();
  setOfflineStorage(memoryStorage());
  confirmAccount(owner, null, "41");
  saveRecipes([TOMATENREIS], new Date());
});
afterEach(() => {
  stop();
  setOfflineStorage(null);
  resetSession();
  vi.unstubAllGlobals();
});
for (const kind of ["whole", "section"] as const)
  describe(`${kind} recipe save stable identity`, () => {
    it.each([owner, "changed@example.org"])(
      "keeps the confirmed ID and updates the owned offline copy (%s)",
      async (email) => {
        const save = saver(kind);
        api
          .mockResolvedValueOnce(
            ok({ email, accountId: "41", avatar: "kaesi" }) as never,
          )
          .mockResolvedValueOnce(ok(updated) as never);
        await save();
        expect(useSession().accountId.value).toBe("41");
        expect(useSession().avatar.value).toBe("kaesi");
        expect(
          api.mock.calls.map(([method, path]) => `${method} ${path}`),
        ).toEqual([
          "get /session",
          kind === "whole" ? "post /recipes" : "put /recipes/{id}",
        ]);
        expect(readRecipes()?.data).toEqual([updated]);
      },
    );
    it.each(["42", undefined])(
      "never writes when the same email lacks the original account proof (%s)",
      async (accountId) => {
        const save = saver(kind);
        api
          .mockResolvedValueOnce(ok({ email: owner, accountId }) as never)
          .mockResolvedValueOnce(ok(updated) as never);
        await save();
        expect(
          api.mock.calls.map(([method, path]) => `${method} ${path}`),
        ).toEqual(["get /session"]);
        expect(readRecipes()).toBeNull();
      },
    );
  });

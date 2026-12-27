import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { request, type ApiResult } from "../api/client";
import { i18n } from "../i18n";
import type { PantryItem } from "./usePantry";
import type { Ingredient } from "../components/useIngredientSuggestions";
import { useQuickPicker } from "./useQuickPicker";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const tomato = { id: 1, name: "Tomate" };
const egg = { id: 71, name: "Ei" };
const rice = { id: 108, name: "Reis" };
const unusual = { id: 11, name: "Melanzani" };
const catalog = [tomato, egg, rice, unusual];
const ok = { ok: true, data: catalog } as ApiResult<typeof catalog>;

function fixture() {
  const pantry = ref<PantryItem[]>([
    { ingredientId: egg.id, name: egg.name },
    { ingredientId: rice.id, name: rice.name, usedUp: true },
  ]);
  const blocked = ref(false);
  const close = vi.fn();
  const save = vi.fn(async (ingredient: Ingredient) => {
    pantry.value = [
      ...pantry.value.filter((item) => item.ingredientId !== ingredient.id),
      { ingredientId: ingredient.id, name: ingredient.name, usedUp: false },
    ];
    return true;
  });
  const model = useQuickPicker({
    pantry: () => pantry.value,
    blocked: () => blocked.value,
    canWrite: () => !blocked.value,
    onClose: close,
    save,
  });
  return { ...model, pantry, blocked, onClose: close, save };
}

beforeEach(() => {
  vi.mocked(request).mockReset();
  i18n.global.locale.value = "de";
});

describe("open quick picker", () => {
  it("loads once, offers canonical localized choices and retains selection across search", async () => {
    const p = fixture();
    let settle!: (result: ApiResult<typeof catalog>) => void;
    vi.mocked(request).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }) as never,
    );
    const load = p.load();
    expect(p.loading.value).toBe(true);
    expect(p.ready.value).toBe(false);
    await p.load();
    expect(request).toHaveBeenCalledExactlyOnceWith("get", "/ingredients", {});
    settle(ok);
    await load;
    expect(p.loading.value).toBe(false);
    expect(p.ready.value).toBe(true);
    expect(p.options.value).toEqual([tomato, rice]);
    p.selected.value = [tomato.id, rice.id];
    expect(p.selectedNames.value).toBe("Tomate, Reis");
    p.all.value = true;
    expect(p.options.value).toEqual([tomato, rice, unusual]);
    p.query.value = "MELANZANI";
    expect(p.options.value).toEqual([unusual]);
    expect(p.selectedNames.value).toBe("Tomate, Reis");
    p.query.value = "UNKNOWN";
    expect(p.options.value).toEqual([]);
    p.close();
    expect(p.onClose).toHaveBeenCalledOnce();
    expect(p.save).not.toHaveBeenCalled();
    const fresh = fixture();
    expect(fresh.selected.value).toEqual([]);
  });

  it("keeps unsuccessful choices selected and closes only after explicit retry succeeds", async () => {
    const p = fixture();
    vi.mocked(request).mockResolvedValue(ok);
    await p.load();
    p.selected.value = [tomato.id, rice.id];
    p.save
      .mockImplementationOnce(async () => {
        p.pantry.value.push({ ingredientId: tomato.id, name: tomato.name });
        return true;
      })
      .mockResolvedValueOnce(false);
    await p.confirmSelection();
    expect(p.save.mock.calls.flat()).toEqual([tomato, rice]);
    expect(p.interrupted.value).toBe(true);
    expect(p.selected.value).toEqual([rice.id]);
    expect(p.selectedNames.value).toBe("Reis");
    // The saved ingredient stays in its original slot, but no longer needs saving.
    expect(p.options.value).toEqual([tomato, rice]);
    expect(p.savedIds.value).toEqual([tomato.id]);
    expect(p.onClose).not.toHaveBeenCalled();
    await p.confirmSelection();
    expect(p.save.mock.calls.flat()).toEqual([tomato, rice, rice]);
    expect(p.selected.value).toEqual([]);
    expect(p.interrupted.value).toBe(false);
    expect(p.onClose).toHaveBeenCalledOnce();
    expect(
      p.pantry.value.filter((item) => item.ingredientId === rice.id),
    ).toEqual([{ ingredientId: rice.id, name: rice.name, usedUp: false }]);
  });

  it("blocks catalog load and writes when unavailable, reports API failures, then retries", async () => {
    const p = fixture();
    p.blocked.value = true;
    await p.load();
    await p.confirmSelection();
    expect(request).not.toHaveBeenCalled();
    expect(p.save).not.toHaveBeenCalled();
    p.blocked.value = false;
    vi.mocked(request).mockResolvedValueOnce({ ok: false, kind: "offline" });
    await p.load();
    expect(p.loadError.value).toBe(
      "Der Zutatenkatalog konnte nicht geladen werden.",
    );
    expect(p.ready.value).toBe(false);
    p.selected.value = [tomato.id];
    await p.confirmSelection();
    expect(p.save).not.toHaveBeenCalled();
    vi.mocked(request).mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 500,
      error: { code: "UNKNOWN", fields: [] },
    });
    await p.load();
    expect(p.loadError.value).toBe(i18n.global.t("errors.code.UNKNOWN"));
    vi.mocked(request).mockResolvedValueOnce(ok);
    await p.load();
    expect(p.loadError.value).toBe("");
    expect(p.ready.value).toBe(true);
    p.blocked.value = true;
    await p.confirmSelection();
    expect(p.save).not.toHaveBeenCalled();
  });

  it("guards pending saves against repeat and close; stops on loss of session/connection", async () => {
    const p = fixture();
    vi.mocked(request).mockResolvedValue(ok);
    await p.load();
    await p.confirmSelection();
    expect(p.save).not.toHaveBeenCalled();
    p.selected.value = [tomato.id, rice.id];
    let settle!: (ok: boolean) => void;
    p.save.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          settle = resolve;
        }),
    );
    const writing = p.confirmSelection();
    expect(p.saving.value).toBe(true);
    await p.confirmSelection();
    await p.load();
    p.close();
    expect(p.save).toHaveBeenCalledOnce();
    expect(p.onClose).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    p.blocked.value = true;
    settle(true);
    await writing;
    expect(p.save).toHaveBeenCalledOnce();
    expect(p.saving.value).toBe(false);
    expect(p.selected.value).toEqual([rice.id]);
    expect(p.interrupted.value).toBe(true);
  });

  it("ignores late catalog after disposal and does not start a later write", async () => {
    const p = fixture();
    let settle!: (result: ApiResult<typeof catalog>) => void;
    vi.mocked(request).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }) as never,
    );
    const loading = p.load();
    p.dispose();
    settle(ok);
    await loading;
    expect(p.ready.value).toBe(false);
    expect(p.options.value).toEqual([]);
    await p.confirmSelection();
    p.close();
    expect(p.save).not.toHaveBeenCalled();
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it("does not start any additional write after the dialog is disposed during an in-flight save", async () => {
    const p = fixture();
    vi.mocked(request).mockResolvedValue(ok);
    await p.load();
    p.selected.value = [tomato.id, rice.id];
    let settle!: (ok: boolean) => void;
    p.save.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          settle = resolve;
        }),
    );
    const writing = p.confirmSelection();
    p.dispose();
    settle(true);
    await writing;
    expect(p.save).toHaveBeenCalledExactlyOnceWith(tomato);
    expect(p.onClose).not.toHaveBeenCalled();
    expect(p.interrupted.value).toBe(true);
  });

  it("keeps choices retryable after a thrown write failure", async () => {
    const p = fixture();
    vi.mocked(request).mockResolvedValue(ok);
    await p.load();
    p.selected.value = [tomato.id];
    p.save.mockRejectedValueOnce(new Error("network"));
    await p.confirmSelection();
    expect(p.saving.value).toBe(false);
    expect(p.interrupted.value).toBe(true);
    expect(p.selected.value).toEqual([tomato.id]);
    expect(p.onClose).not.toHaveBeenCalled();
  });
});

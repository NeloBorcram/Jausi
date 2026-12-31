import { computed, ref } from "vue";
import { request } from "../api/client";
import { CATALOG_TTL, readSessionData } from "../account/sessionReads";
import { alertText, i18n } from "../i18n";
import type { Ingredient } from "../components/useIngredientSuggestions";
import type { PantryItem } from "./usePantry";
import { quickCandidates, saveQuickSelection } from "./quickSelection";

type QuickPickerOptions = {
  pantry: () => PantryItem[];
  blocked: () => boolean;
  canWrite: () => boolean;
  save: (ingredient: Ingredient) => Promise<boolean>;
  onClose: () => void;
};

/** Selection lifetime is one dialog; no persisted data until explicit confirmation. */
export function useQuickPicker(props: QuickPickerOptions) {
  const catalog = ref<Ingredient[]>([]);
  const selected = ref<number[]>([]);
  // Keep the list of candidates fixed for this dialog, even when some writes succeed.
  const initialPantry = props.pantry().map((item) => ({ ...item }));
  const savedIds = ref<number[]>([]);
  const query = ref("");
  const all = ref(false);
  const loading = ref(false);
  const loadError = ref("");
  const ready = ref(false);
  const saving = ref(false);
  const interrupted = ref(false);
  let disposed = false;
  const selectedNames = computed(() =>
    selected.value
      .map(
        (id) => catalog.value.find((ingredient) => ingredient.id === id)?.name,
      )
      .filter(Boolean)
      .join(", "),
  );
  const options = computed(() =>
    quickCandidates(catalog.value, initialPantry, query.value, all.value),
  );
  const present = (ingredientId: number) =>
    props
      .pantry()
      .some((item) => item.ingredientId === ingredientId && !item.usedUp);

  async function load() {
    if (disposed || props.blocked() || loading.value || saving.value) return;
    loading.value = true;
    ready.value = false;
    loadError.value = "";
    const { result } = await readSessionData(
      "ingredients",
      CATALOG_TTL,
      () => request("get", "/ingredients", {}),
      true,
      true,
    );
    if (disposed) return;
    loading.value = false;
    if (!result.ok) {
      loadError.value =
        alertText(
          result.kind === "offline"
            ? { kind: "offline" }
            : { kind: "error", error: result.error },
        ) ?? i18n.global.t("quickPantry.loadFailed");
      return;
    }
    catalog.value = result.data;
    ready.value = true;
  }

  function close() {
    if (!saving.value && !disposed) props.onClose();
  }

  async function confirmSelection() {
    if (
      disposed ||
      saving.value ||
      !ready.value ||
      !props.canWrite() ||
      !selected.value.length
    )
      return;
    saving.value = true;
    interrupted.value = false;
    try {
      interrupted.value = !(await saveQuickSelection(
        selected.value,
        catalog.value,
        () => !disposed && props.canWrite(),
        present,
        props.save,
        (id) => {
          if (present(id) && !savedIds.value.includes(id)) {
            savedIds.value = [...savedIds.value, id];
          }
          selected.value = selected.value.filter((value) => value !== id);
        },
      ));
    } catch {
      interrupted.value = true;
    } finally {
      saving.value = false;
    }
    if (!interrupted.value) close();
  }

  function dispose() {
    disposed = true;
  }

  return {
    selected,
    savedIds,
    query,
    all,
    loading,
    loadError,
    ready,
    saving,
    interrupted,
    selectedNames,
    options,
    load,
    close,
    confirmSelection,
    dispose,
  };
}

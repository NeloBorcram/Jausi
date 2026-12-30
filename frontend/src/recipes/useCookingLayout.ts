import { onMounted, onScopeDispose, ref, watch, type Ref } from "vue";
import { request } from "../api/client";
import { sessionRevision, useSession } from "../account/useSession";
import { writesBlocked } from "../offline/offlineStatus";
import type { CookingLayout } from "./adaptiveCooking";
export function useCookingLayout(enabled: Readonly<Ref<boolean>>) {
  const layout = ref<CookingLayout>("ACCORDION");
  const available = ref(false);
  const { state } = useSession();
  let generation = 0;
  let disposed = false;
  async function load() {
    const run = ++generation;
    available.value = false;
    layout.value = "ACCORDION";
    if (
      disposed ||
      !enabled.value ||
      state.value !== "signedIn" ||
      writesBlocked.value
    )
      return;
    const result = await request("get", "/cooking-layout");
    if (
      disposed ||
      !enabled.value ||
      run !== generation ||
      state.value !== "signedIn" ||
      writesBlocked.value
    )
      return;
    if (
      result.ok &&
      ["ACCORDION", "TABS", "GUIDED"].includes(result.data.layout)
    ) {
      layout.value = result.data.layout;
      available.value = true;
    }
  }
  onMounted(() => void load());
  watch([enabled, sessionRevision, state, writesBlocked], () => void load(), {
    flush: "sync",
  });
  onScopeDispose(() => {
    disposed = true;
    generation++;
  });
  return { layout, available, refresh: load };
}

import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import { onBeforeRouteLeave } from "vue-router";

/**
 * Warns before unsaved changes are lost: an in-page question when the user navigates inside
 * the app, the browser's own warning when the tab is closed or reloaded.
 * Source: https://router.vuejs.org/guide/advanced/navigation-guards.html#In-Component-Guards
 * Source: https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event
 */
export function useLeaveGuard(dirty: Ref<boolean>): {
  /** true while the question is shown. */
  asking: Ref<boolean>;
  /** Answer "keep editing": the navigation is cancelled. */
  stay: () => void;
  /** Answer "discard": the navigation goes on. */
  discard: () => void;
} {
  const asking = ref(false);
  let answer: ((leave: boolean) => void) | null = null;

  function settle(leave: boolean): void {
    asking.value = false;
    answer?.(leave);
    answer = null;
  }

  onBeforeRouteLeave(() => {
    if (!dirty.value) return true;
    answer?.(false);
    asking.value = true;
    return new Promise<boolean>((resolve) => {
      answer = resolve;
    });
  });

  function warn(event: BeforeUnloadEvent): void {
    if (!dirty.value) return;
    event.preventDefault();
    event.returnValue = "";
  }
  onMounted(() => window.addEventListener("beforeunload", warn));
  onBeforeUnmount(() => window.removeEventListener("beforeunload", warn));

  return { asking, stay: () => settle(false), discard: () => settle(true) };
}

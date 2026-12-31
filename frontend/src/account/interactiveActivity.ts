// A scheduling hint only; never proof of authentication or a permission.
const ACTIVE_WINDOW = 15_000;
export function createInteractiveActivity(now = Date.now) {
  let last: number | null = null;
  return {
    mark: () => {
      last = now();
    },
    recent: (visible: boolean) =>
      visible && last !== null && now() - last <= ACTIVE_WINDOW,
  };
}
const activity = createInteractiveActivity();
export function recentInteractiveActivity(): boolean {
  return (
    typeof document !== "undefined" &&
    activity.recent(document.visibilityState === "visible")
  );
}
export function listenForInteractiveActivity(): void {
  if (document.visibilityState === "visible") activity.mark();
  for (const event of ["pointerdown", "keydown", "touchstart", "wheel"]) {
    window.addEventListener(
      event,
      (input) => {
        if (input.isTrusted) activity.mark();
      },
      { passive: true, capture: true },
    );
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") activity.mark();
  });
}

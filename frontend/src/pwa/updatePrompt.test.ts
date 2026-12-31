import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyUpdate,
  dismiss,
  needRefresh,
  registerUpdatePrompt,
  resetUpdatePrompt,
  type RegisterSW,
} from "./updatePrompt";

// After a deploy the old version stays until the service worker is renewed. A new version
// is announced and only loaded on the user's click, so no unsaved input is lost.

type Options = Parameters<RegisterSW>[0];

/** Stand-in for registerSW from virtual:pwa-register; keeps the options it got. */
function fakeRegister() {
  const updateSW = vi.fn(async () => {});
  let options: Options = {};
  const register = vi.fn((given: Options = {}) => {
    options = given;
    return updateSW;
  }) as unknown as RegisterSW;
  return { register, updateSW, options: () => options };
}

describe("update prompt", () => {
  beforeEach(() => resetUpdatePrompt());

  it("shows nothing before a new version is waiting", () => {
    registerUpdatePrompt(fakeRegister().register);
    expect(needRefresh.value).toBe(false);
  });

  it("registers the service worker without immediate reload", () => {
    const fake = fakeRegister();
    registerUpdatePrompt(fake.register);
    expect(fake.register).toHaveBeenCalledTimes(1);
    expect(fake.options().immediate).not.toBe(false);
    expect(fake.updateSW).not.toHaveBeenCalled();
  });

  it("sets needRefresh when a new version is waiting", () => {
    const fake = fakeRegister();
    registerUpdatePrompt(fake.register);
    fake.options().onNeedRefresh?.();
    expect(needRefresh.value).toBe(true);
    // Loading waits for the click.
    expect(fake.updateSW).not.toHaveBeenCalled();
  });

  it("checks for updates when the tab becomes visible and on reconnect", async () => {
    vi.useFakeTimers();
    const doc = new EventTarget();
    Object.defineProperty(doc, "visibilityState", { value: "visible" });
    const win = new EventTarget();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", win);
    const registration = { update: vi.fn(async () => {}), waiting: null };
    try {
      const fake = fakeRegister();
      registerUpdatePrompt(fake.register);
      fake
        .options()
        .onRegisteredSW?.(
          "/sw.js",
          registration as unknown as ServiceWorkerRegistration,
        );
      await vi.advanceTimersByTimeAsync(60_000);
      expect(registration.update).toHaveBeenCalled();
      registration.update.mockClear();
      doc.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      expect(registration.update).toHaveBeenCalledTimes(1);
      await Promise.resolve();
      registration.update.mockClear();
      win.dispatchEvent(new Event("online"));
      await Promise.resolve();
      expect(registration.update).toHaveBeenCalledTimes(1);
      expect(fake.updateSW).not.toHaveBeenCalled();
    } finally {
      resetUpdatePrompt();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("applyUpdate activates the new worker and reloads", async () => {
    const fake = fakeRegister();
    registerUpdatePrompt(fake.register);
    fake.options().onNeedRefresh?.();
    await applyUpdate();
    expect(fake.updateSW).toHaveBeenCalledWith(true);
  });

  it("dismiss hides the notice without loading", () => {
    const fake = fakeRegister();
    registerUpdatePrompt(fake.register);
    fake.options().onNeedRefresh?.();
    dismiss();
    expect(needRefresh.value).toBe(false);
    expect(fake.updateSW).not.toHaveBeenCalled();
  });

  it("applyUpdate before registration does nothing and does not throw", async () => {
    await expect(applyUpdate()).resolves.toBeUndefined();
  });
});

// After "Close" the keyboard user continues where they were: focus goes back to the
// element focused before the notice, or to <main>, never to the page body (WCAG 2.4.3).
// No DOM in Vitest: a minimal stand-in for document and elements is enough.
describe("dismiss: focus return", () => {
  function element(isConnected = true) {
    return { isConnected, focus: vi.fn() };
  }
  let main: ReturnType<typeof element>;

  beforeEach(() => {
    resetUpdatePrompt();
    main = element();
    vi.stubGlobal("document", {
      querySelector: (selector: string) => (selector === "main" ? main : null),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("focuses the previously focused element", () => {
    const previous = element();
    dismiss(previous as unknown as HTMLElement);
    expect(previous.focus).toHaveBeenCalledTimes(1);
    expect(main.focus).not.toHaveBeenCalled();
  });

  it("falls back to <main> when the previous element is gone", () => {
    const previous = element(false);
    dismiss(previous as unknown as HTMLElement);
    expect(previous.focus).not.toHaveBeenCalled();
    expect(main.focus).toHaveBeenCalledTimes(1);
  });

  it("falls back to <main> when nothing was focused before", () => {
    dismiss(null);
    expect(main.focus).toHaveBeenCalledTimes(1);
  });
});

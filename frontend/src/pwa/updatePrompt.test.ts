import { beforeEach, describe, expect, it, vi } from "vitest";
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
  const updateSW = vi.fn(async (_reload?: boolean) => {});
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

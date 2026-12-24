import { ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createNormalView, readNormalView } from "./useNormalView";
import type { SessionState } from "./useSession";

const privileged = {
  available: true,
  enabled: false,
  canEnter: true,
  canRestore: false,
};
const normal = {
  available: true,
  enabled: true,
  canEnter: false,
  canRestore: true,
};
const basic = {
  available: true,
  enabled: false,
  canEnter: false,
  canRestore: false,
};
const suppressed = { ...normal, canRestore: false };

function session() {
  return {
    state: ref<SessionState>("signedIn"),
    email: ref<string | null>("first@example.org"),
  };
}

function deferred<T>() {
  let finish: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => (finish = resolve));
  return { promise, finish };
}

describe("normal view status", () => {
  it.each([
    null,
    {},
    { ...privileged, available: false },
    { ...privileged, enabled: true },
    { ...normal, canEnter: true },
    { ...normal, canRestore: "true" },
    { available: true, enabled: false, canEnter: false },
  ])("rejects malformed or contradictory state %j", (value) => {
    expect(readNormalView(value)).toBeNull();
  });

  it.each([privileged, normal, basic, suppressed])(
    "accepts a consistent explicit state %j",
    (value) => expect(readNormalView(value)).toEqual(value),
  );
});

describe("normal view control", () => {
  it("only sends server-approved changes and refreshes authoritative state", async () => {
    const load = vi.fn<() => Promise<unknown>>();
    const send = vi.fn<(enabled: boolean) => Promise<boolean>>();
    const invalidateAdmin = vi.fn();
    const refreshAdmin = vi.fn();
    const view = createNormalView(
      session(),
      load,
      send,
      invalidateAdmin,
      refreshAdmin,
    );
    expect(await view.change(true)).toBe(false);
    expect(send).not.toHaveBeenCalled();
    load.mockResolvedValueOnce(privileged).mockResolvedValueOnce(normal);
    send.mockResolvedValueOnce(true);
    await view.refresh();
    expect(await view.change(false)).toBe(false);
    expect(await view.change(true)).toBe(true);
    expect(send).toHaveBeenCalledWith(true);
    expect(view.status.value).toEqual(normal);
    expect(invalidateAdmin).toHaveBeenCalled();
    expect(refreshAdmin).toHaveBeenCalled();
  });

  it("does not restore when server denies the fresh proof", async () => {
    const send = vi.fn(async () => true);
    const view = createNormalView(
      session(),
      async () => suppressed,
      send,
      vi.fn(),
      vi.fn(),
    );
    await view.refresh();
    expect(await view.change(false)).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("does not infer success after a failed or uncertain change", async () => {
    const view = createNormalView(
      session(),
      async () => privileged,
      async () => false,
      vi.fn(),
      vi.fn(),
    );
    await view.refresh();
    expect(await view.change(true)).toBe(false);
    expect(view.failed.value).toBe(true);
    expect(view.status.value).toBeNull();
  });

  it("clears state and refuses slow responses after session switch", async () => {
    const current = session();
    const answer = deferred<unknown>();
    const view = createNormalView(
      current,
      () => answer.promise,
      vi.fn(),
      vi.fn(),
      vi.fn(),
    );
    const load = view.refresh();
    current.email.value = "second@example.org";
    answer.finish(privileged);
    await load;
    expect(view.status.value).toBeNull();
  });

  it("invalidates stale mutations after the current session changes", async () => {
    const current = session();
    const result = deferred<boolean>();
    const refreshAdmin = vi.fn();
    const view = createNormalView(
      current,
      async () => privileged,
      () => result.promise,
      vi.fn(),
      refreshAdmin,
    );
    await view.refresh();
    const mutation = view.change(true);
    current.state.value = "signedOut";
    result.finish(true);
    expect(await mutation).toBe(false);
    expect(view.status.value).toBeNull();
    expect(refreshAdmin).not.toHaveBeenCalled();
  });

  it("never applies a reading produced before a newer invalidation", async () => {
    const first = deferred<unknown>();
    const view = createNormalView(
      session(),
      () => first.promise,
      vi.fn(),
      vi.fn(),
      vi.fn(),
    );
    const loading = view.refresh();
    view.invalidate();
    first.finish(normal);
    await loading;
    expect(view.status.value).toBeNull();
  });
});

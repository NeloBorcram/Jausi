import { ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { canOpenAdminConsole, createAdminAccess } from "./useAdminAccess";
import type { SessionState } from "./useSession";

const admin = { adminConsole: true, roles: ["USER", "ADMIN"] };
const ordinary = { adminConsole: true, roles: ["USER"] };

function session() {
  return {
    state: ref<SessionState>("signedIn"),
    email: ref<string | null>("first@example.org"),
  };
}

function pending() {
  let finish: (value: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolve) => (finish = resolve));
  return { promise, finish };
}

describe("admin console permission", () => {
  it.each(["OWNER", "ADMIN", "MODERATOR", "DEV"])(
    "accepts the explicit allowed effective role %s with the enabled flag",
    (role) => {
      expect(
        canOpenAdminConsole({ adminConsole: true, roles: ["USER", role] }),
      ).toBe(true);
    },
  );

  it.each([
    null,
    {},
    ordinary,
    { roles: ["OWNER"] },
    { adminConsole: false, roles: ["OWNER"] },
    { adminConsole: "true", roles: ["OWNER"] },
    { adminConsole: true, roles: "OWNER" },
    { adminConsole: true, roles: ["admin"] },
    { adminConsole: true, roles: ["OWNER", 123] },
    { adminConsole: true, roles: ["UNKNOWN"] },
  ])(
    "fails closed for malformed, absent or insufficient permission %j",
    (data) => {
      expect(canOpenAdminConsole(data)).toBe(false);
    },
  );

  it("is denied until freshly confirmed and denies on failure", async () => {
    const load = vi.fn<() => Promise<unknown>>();
    const access = createAdminAccess(session(), load);
    expect(access.allowed.value).toBe(false);
    load.mockResolvedValueOnce(admin);
    expect(await access.refresh()).toBe(true);
    expect(access.allowed.value).toBe(true);
    load.mockRejectedValueOnce(new Error("unavailable"));
    const refresh = access.refresh();
    expect(access.allowed.value).toBe(false);
    expect(await refresh).toBe(false);
    expect(access.allowed.value).toBe(false);
  });

  it("clears privilege synchronously on account switch", async () => {
    const current = session();
    const access = createAdminAccess(current, async () => admin);
    await access.refresh();
    current.email.value = "second@example.org";
    expect(access.allowed.value).toBe(false);
  });

  it("cannot restore a privilege after logout or unknown session", async () => {
    const current = session();
    const response = pending();
    const access = createAdminAccess(current, () => response.promise);
    const refresh = access.refresh();
    current.state.value = "signedOut";
    current.email.value = null;
    response.finish(admin);
    expect(await refresh).toBe(false);
    expect(access.allowed.value).toBe(false);
    current.state.value = "unknown";
    expect(await access.refresh()).toBe(false);
  });

  it("cannot grant previous account privileges after switching accounts", async () => {
    const current = session();
    const first = pending();
    const access = createAdminAccess(current, () => first.promise);
    const refresh = access.refresh();
    current.email.value = "second@example.org";
    first.finish(admin);
    expect(await refresh).toBe(false);
    expect(access.allowed.value).toBe(false);
  });

  it("a slow permission result cannot overwrite a newer denied result", async () => {
    const first = pending();
    const load = vi.fn<() => Promise<unknown>>();
    load.mockReturnValueOnce(first.promise).mockResolvedValueOnce(ordinary);
    const access = createAdminAccess(session(), load);
    const stale = access.refresh();
    expect(await access.refresh()).toBe(false);
    first.finish(admin);
    expect(await stale).toBe(false);
    expect(access.allowed.value).toBe(false);
  });

  it("coalesces overlapping lifecycle and route checks for the same session", async () => {
    const response = pending();
    const load = vi.fn(() => response.promise);
    const access = createAdminAccess(session(), load);
    const first = access.refreshIfIdle();
    const second = access.refreshIfIdle();
    expect(load).toHaveBeenCalledOnce();
    response.finish(admin);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(access.allowed.value).toBe(true);
    expect(await access.refreshIfIdle()).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not coalesce across an invalidated session", async () => {
    const firstResponse = pending();
    const secondResponse = pending();
    const load = vi
      .fn<() => Promise<unknown>>()
      .mockReturnValueOnce(firstResponse.promise)
      .mockReturnValueOnce(secondResponse.promise);
    const current = session();
    const access = createAdminAccess(current, load);
    const stale = access.refreshIfIdle();
    current.email.value = "second@example.org";
    const active = access.refreshIfIdle();
    expect(load).toHaveBeenCalledTimes(2);
    firstResponse.finish(admin);
    expect(await stale).toBe(false);
    expect(access.allowed.value).toBe(false);
    expect(access.checking.value).toBe(true);
    secondResponse.finish(ordinary);
    expect(await active).toBe(false);
    expect(access.allowed.value).toBe(false);
  });

  it("explicit invalidation rejects a still pending response", async () => {
    const response = pending();
    const access = createAdminAccess(session(), () => response.promise);
    const refresh = access.refresh();
    access.invalidate();
    response.finish(admin);
    expect(await refresh).toBe(false);
    expect(access.allowed.value).toBe(false);
  });
});

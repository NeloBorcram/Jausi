import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../account/useSession";
import { request, isOffline } from "../api/client";
import { useShoppingGuestLink } from "./useShoppingGuestLink";

vi.mock("../api/client", async (original) => ({
  ...(await original<typeof import("../api/client")>()),
  request: vi.fn(),
}));
const api = vi.mocked(request);
const expiry = "2099-12-27T00:00:00Z";
const token = "B".repeat(43);
let scope: ReturnType<typeof effectScope>;
const allowed = ref(true);
const id = ref(1);
function subject() {
  scope = effectScope();
  return scope.run(() =>
    useShoppingGuestLink(
      () => id.value,
      () => allowed.value,
      () => "https://jausi.example",
    ),
  )!;
}
beforeEach(() => {
  resetSession();
  confirmAccount("owner@example.test", null, "1");
  isOffline.value = false;
  allowed.value = true;
  id.value = 1;
  api.mockReset();
});
afterEach(() => {
  scope?.stop();
  resetSession();
});

describe("owner-only guest link controls", () => {
  it("creates a link only via a verified owner request, and only the new result exposes its secret", async () => {
    const link = subject();
    api.mockResolvedValueOnce({ ok: true, data: { expiresAt: null } } as never);
    await link.load();
    expect(link.active.value).toBe(false);
    api.mockResolvedValueOnce({
      ok: true,
      data: { token, expiresAt: expiry },
    } as never);
    await link.issue();
    expect(api).toHaveBeenLastCalledWith(
      "post",
      "/shopping-lists/{listId}/guest-link",
      { params: { listId: 1 } },
    );
    expect(link.url.value).toBe(
      "https://jausi.example/shared-shopping#" + token,
    );
    expect(link.active.value).toBe(true);
    api.mockResolvedValueOnce({
      ok: true,
      data: { expiresAt: expiry },
    } as never);
    await link.load();
    expect(link.url.value).toBe("");
    expect(link.active.value).toBe(true);
    api.mockResolvedValueOnce({ ok: true, data: undefined } as never);
    await link.revoke();
    expect(link.active.value).toBe(false);
  });

  it("allows revocation when the sharing flag is off, but not creation", async () => {
    const link = subject();
    allowed.value = false;
    await link.issue();
    expect(api).not.toHaveBeenCalled();
    api.mockResolvedValueOnce({
      ok: true,
      data: { expiresAt: expiry },
    } as never);
    await link.load();
    expect(link.active.value).toBe(true);
    api.mockResolvedValueOnce({ ok: true, data: undefined } as never);
    await link.revoke();
    expect(link.active.value).toBe(false);
  });

  it("discards a late-issued token after logout or list selection", async () => {
    const link = subject();
    let settle!: (value: never) => void;
    api.mockReturnValueOnce(
      new Promise<never>((resolve) => {
        settle = resolve;
      }),
    );
    const old = link.issue();
    id.value = 2;
    sessionRevision.value++;
    settle({ ok: true, data: { token, expiresAt: expiry } } as never);
    await old;
    expect(link.url.value).toBe("");
    expect(link.active.value).toBe(false);
  });

  it("never automatically repeats an uncertain rotation or revocation; status can be refreshed", async () => {
    const link = subject();
    api.mockRejectedValueOnce(new Error("network"));
    await link.issue();
    expect(link.failure.value).toBe(true);
    expect(link.url.value).toBe("");
    expect(api).toHaveBeenCalledTimes(1);
    api.mockResolvedValueOnce({
      ok: true,
      data: { expiresAt: expiry },
    } as never);
    await link.load();
    expect(link.failure.value).toBe(false);
    expect(link.active.value).toBe(true);
  });
});

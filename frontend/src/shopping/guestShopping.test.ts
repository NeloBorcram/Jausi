import { afterEach, describe, expect, it, vi } from "vitest";
import {
  guestTokenFromHash,
  guestLinkUrl,
  requestGuestList,
  setGuestChecked,
  useGuestShopping,
} from "./guestShopping";
import { effectScope, ref } from "vue";
import type { components } from "../api/schema";

const token = "A".repeat(43);
const valid: components["schemas"]["ShoppingGuestList"] = {
  expiresAt: "2099-12-27T00:00:00Z",
  items: [
    {
      id: 21,
      name: "Flour",
      category: "PANTRY",
      quantityText: null,
      unit: "G",
      packSize: 1000,
      missingAmount: 550,
      packages: 1,
      checked: false,
    },
  ],
};
const respond = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status });
afterEach(() => vi.unstubAllGlobals());

describe("guest capability transport", () => {
  it("only accepts strict URL fragments, never tokens in query strings or paths", () => {
    expect(guestTokenFromHash("#" + token)).toBe(token);
    for (const bad of [
      token,
      "#",
      "#token=" + token,
      "#a/b",
      "#" + token + "=",
    ]) {
      expect(guestTokenFromHash(bad)).toBeNull();
    }
    const url = guestLinkUrl("https://jausi.example", token);
    expect(new URL(url).pathname).toBe("/shared-shopping");
    expect(new URL(url).search).toBe("");
    expect(new URL(url).hash).toBe("#" + token);
  });

  it("uses a stateless no-cache/no-referrer capability request, without the secret in the network URL", async () => {
    const fetch = vi.fn().mockResolvedValue(respond(valid));
    vi.stubGlobal("fetch", fetch);
    expect(await requestGuestList(token, "en")).toEqual({
      ok: true,
      data: valid,
    });
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/shared-shopping",
      expect.objectContaining({
        method: "GET",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        headers: expect.objectContaining({
          "X-Jausi-Guest-Token": token,
          "Accept-Language": "en",
        }),
      }),
    );
  });

  it("allows the exact hosted staging HTTP Basic gateway without using Authorization for the guest capability", async () => {
    const fetch = vi.fn().mockResolvedValue(respond(valid));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("location", { origin: "https://app-staging.jausi.at" });
    await requestGuestList(token, "en");
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/shared-shopping",
      expect.objectContaining({
        credentials: "same-origin",
        headers: expect.objectContaining({ "X-Jausi-Guest-Token": token }),
      }),
    );
    expect(fetch.mock.calls[0]?.[1]?.headers).not.toHaveProperty(
      "Authorization",
    );
    vi.stubGlobal("location", {
      origin: "https://app-staging.jausi.at.evil.invalid",
    });
    await requestGuestList(token, "en");
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/shared-shopping",
      expect.objectContaining({ credentials: "omit" }),
    );
  });

  it("sends only an absolute checked state, never a toggle or an edit", async () => {
    const fetch = vi.fn().mockResolvedValue(respond(valid));
    vi.stubGlobal("fetch", fetch);
    await setGuestChecked(token, "de", 21, true);
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/shared-shopping/items/21",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ checked: true }),
        credentials: "omit",
      }),
    );
    expect(await setGuestChecked(token, "en", -1, false)).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("fails closed for missing, expired, malformed or over-sharing results", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await requestGuestList("bad", "en")).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce(respond({}, 404));
    expect(await requestGuestList(token, "en")).toEqual({
      ok: false,
      kind: "unavailable",
    });
    fetch.mockResolvedValueOnce(respond({ ...valid, accountId: 7 }));
    expect(await requestGuestList(token, "en")).toEqual({
      ok: false,
      kind: "network",
    });
    fetch.mockResolvedValueOnce(
      respond({ ...valid, items: [{ ...valid.items[0], stockAmount: 200 }] }),
    );
    expect(await requestGuestList(token, "en")).toEqual({
      ok: false,
      kind: "network",
    });
    fetch.mockResolvedValueOnce(respond({}, 409));
    expect(await requestGuestList(token, "en")).toEqual({
      ok: false,
      kind: "conflict",
    });
    fetch.mockRejectedValueOnce(new Error("offline"));
    expect(await requestGuestList(token, "en")).toEqual({
      ok: false,
      kind: "network",
    });
  });
});

describe("guest shopping state", () => {
  it("clears data on revocation and does not retry an uncertain mutation", async () => {
    const scope = effectScope();
    const hash = ref("#" + token);
    const fetch = vi.fn().mockResolvedValueOnce(respond(valid));
    vi.stubGlobal("fetch", fetch);
    const subject = scope.run(() =>
      useGuestShopping(
        () => hash.value,
        () => "en",
      ),
    )!;
    await subject.load();
    expect(subject.list.value).toEqual(valid);
    fetch.mockRejectedValueOnce(new Error("lost connection"));
    await subject.check(21, true);
    expect(subject.list.value).toBeNull();
    expect(subject.failure.value).toBe("network");
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockResolvedValueOnce(respond({}, 404));
    await subject.load();
    expect(subject.list.value).toBeNull();
    expect(subject.failure.value).toBe("unavailable");
    scope.stop();
  });

  it("discards any response from the previous capability, even when it arrives later", async () => {
    const scope = effectScope();
    const hash = ref("#" + token);
    let resolve!: (response: Response) => void;
    const fetch = vi.fn().mockReturnValueOnce(
      new Promise<Response>((accept) => {
        resolve = accept;
      }),
    );
    vi.stubGlobal("fetch", fetch);
    const subject = scope.run(() =>
      useGuestShopping(
        () => hash.value,
        () => "en",
      ),
    )!;
    const old = subject.load();
    hash.value = "#bad";
    resolve(respond(valid));
    await old;
    expect(subject.list.value).toBeNull();
    expect(subject.busy.value).toBe(false);
    await subject.load();
    expect(subject.failure.value).toBe("unavailable");
    scope.stop();
  });

  it("applies only the server-confirmed check result", async () => {
    const scope = effectScope();
    const fetch = vi.fn().mockResolvedValueOnce(respond(valid));
    vi.stubGlobal("fetch", fetch);
    const subject = scope.run(() =>
      useGuestShopping(
        () => "#" + token,
        () => "en",
      ),
    )!;
    await subject.load();
    const checked = { ...valid, items: [{ ...valid.items[0], checked: true }] };
    fetch.mockResolvedValueOnce(respond(checked));
    await subject.check(21, true);
    expect(subject.list.value).toEqual(checked);
    expect(subject.remaining.value).toHaveLength(0);
    expect(subject.checked.value).toHaveLength(1);
    scope.stop();
  });
});

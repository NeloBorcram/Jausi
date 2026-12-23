import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/client";
import { identityLoginUrl, useIdentity } from "./useIdentity";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));
vi.mock("vue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue")>()),
  // The options-loading hook is unrelated to these focused migration tests.
  onMounted: vi.fn(),
}));

const requestMock = vi.mocked(request);
const assign = vi.fn();

beforeEach(() => {
  requestMock.mockReset();
  assign.mockReset();
  vi.stubGlobal("window", { location: { assign } });
});

afterEach(() => vi.unstubAllGlobals());

describe("explicit verified e-mail replacement intent", () => {
  it("sends only the replacement address, not credentials or account id", async () => {
    requestMock.mockResolvedValueOnce({ ok: true, data: undefined });
    const identity = useIdentity();

    await identity.migrate("verified@example.org");

    expect(requestMock).toHaveBeenCalledOnce();
    expect(requestMock).toHaveBeenCalledWith("post", "/auth/migrate", {
      body: { replacementEmail: "verified@example.org" },
    });
    expect(assign).toHaveBeenCalledWith(identityLoginUrl);
    expect(identity.failed.value).toBe(false);
  });

  it("keeps the previous no-body migration contract for an omitted replacement", async () => {
    requestMock.mockResolvedValueOnce({ ok: true, data: undefined });

    await useIdentity().migrate();

    expect(requestMock).toHaveBeenCalledWith("post", "/auth/migrate");
    expect(assign).toHaveBeenCalledWith(identityLoginUrl);
  });

  it("does not initiate OIDC when the server rejects the replacement", async () => {
    requestMock.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 403,
      error: { code: "FORBIDDEN", fields: [] },
    });
    const identity = useIdentity();

    await identity.migrate("verified@example.org");

    expect(identity.failed.value).toBe(true);
    expect(assign).not.toHaveBeenCalled();
  });
});

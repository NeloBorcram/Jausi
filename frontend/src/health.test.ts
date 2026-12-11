import { describe, expect, it, vi } from "vitest";
import { checkHealth } from "./health";

describe("hosting health indicator", () => {
  it("shows available only for a healthy server", async () => {
    const request = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ status: "UP" }) });
    expect(await checkHealth(request)).toBe(true);
  });
  it("handles an unreachable server without throwing", async () => {
    const request = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await checkHealth(request)).toBe(false);
  });
});

describe("hosting health indicator with the browser's fetch", () => {
  it("asks the health endpoint of the same server", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ status: "UP" }) });
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(await checkHealth()).toBe(true);
      expect(fetchMock.mock.calls[0]![0]).toBe("/actuator/health");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

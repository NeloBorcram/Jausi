import { describe, it, expect, vi } from "vitest";
import { ref } from "vue";
import { createLinkedDeletion } from "./linkedDeletion";

function setup() {
  const revision = ref(1);
  const navigate = vi.fn();
  const completed = vi.fn();
  const api = {
    read: vi
      .fn()
      .mockResolvedValue({ enabled: true, linked: true, canConfirm: true }),
    start: vi.fn().mockResolvedValue({
      authorizationUrl: "/oauth2/authorization/keycloak",
    }),
    remove: vi.fn().mockResolvedValue({ status: "COMPLETE" }),
  };
  return {
    api,
    revision,
    navigate,
    completed,
    flow: createLinkedDeletion(api, revision, navigate, completed),
  };
}
describe("linked account deletion", () => {
  it("ignores completion after its view is closed", async () => {
    const s = setup();
    await s.flow.load();
    let finish!: (v: { status: string }) => void;
    s.api.remove.mockReturnValue(new Promise((r) => (finish = r)));
    const pending = s.flow.remove(true);
    s.flow.reset();
    finish({ status: "COMPLETE" });
    await pending;
    expect(s.completed).not.toHaveBeenCalled();
  });
  it("requires a discovered capability and explicit confirmation", async () => {
    const s = setup();
    await s.flow.remove(false);
    expect(s.api.remove).not.toHaveBeenCalled();
    await s.flow.load();
    await s.flow.remove(true);
    expect(s.api.remove).toHaveBeenCalledTimes(1);
    expect(s.completed).toHaveBeenCalledWith("COMPLETE");
  });
  it("does not claim completion for pending recovery", async () => {
    const s = setup();
    s.api.remove.mockResolvedValue({ status: "PENDING" });
    await s.flow.load();
    await s.flow.remove(true);
    expect(s.completed).toHaveBeenCalledWith("PENDING");
  });
  it("never navigates to a provider supplied arbitrary URL", async () => {
    const s = setup();
    s.api.start.mockResolvedValue({ authorizationUrl: "https://example.org/" });
    await s.flow.load();
    await s.flow.start();
    expect(s.navigate).not.toHaveBeenCalled();
    expect(s.flow.failed.value).toBe(true);
  });
  it("discards stale-session answers and does not retry an uncertain deletion", async () => {
    const s = setup();
    await s.flow.load();
    let resolve!: (v: { status: string }) => void;
    s.api.remove.mockReturnValue(new Promise((r) => (resolve = r)));
    const pending = s.flow.remove(true);
    s.revision.value++;
    resolve({ status: "COMPLETE" });
    await pending;
    expect(s.completed).not.toHaveBeenCalled();
    expect(s.api.remove).toHaveBeenCalledTimes(1);
  });
  it("clears confirmation capability on transport failure", async () => {
    const s = setup();
    await s.flow.load();
    s.api.remove.mockRejectedValue(new Error("unavailable"));
    await s.flow.remove(true);
    await s.flow.remove(true);
    expect(s.api.remove).toHaveBeenCalledTimes(1);
    expect(s.completed).not.toHaveBeenCalled();
  });
});

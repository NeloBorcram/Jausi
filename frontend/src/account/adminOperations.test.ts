import { describe, it, expect, vi } from "vitest";
import { ref } from "vue";
import { createAdminOperations } from "./adminOperations";
const id = "00000000-0000-4000-8000-000000000001";
function fixture() {
  const revision = ref(0);
  const read = vi.fn<() => Promise<unknown>>(),
    retry = vi.fn<(id: string) => Promise<unknown>>();
  const api = createAdminOperations(read, retry, revision);
  return { revision, read, retry, api };
}
describe("operator deletion recovery", () => {
  it("requires a fresh bounded snapshot and explicit confirmation then sends once", async () => {
    const f = fixture();
    f.read.mockResolvedValue({
      administrative: [],
      deletions: [
        { operationId: id, targetId: 8, requestedAt: "2026-12-25T10:00:00Z" },
      ],
      deletionEvents: [],
      canRetryDeletion: true,
    });
    await f.api.load();
    await f.api.retry(id, false);
    expect(f.retry).not.toHaveBeenCalled();
    f.retry.mockResolvedValue({ outcome: "PENDING" });
    await f.api.retry(id, true);
    await f.api.retry(id, true);
    expect(f.retry).toHaveBeenCalledExactlyOnceWith(id);
    expect(f.api.status.value).toBe("pending");
    expect(f.api.snapshot.value).toBeNull();
  });
  it("rejects malformed or unknown snapshots and never accepts a caller-selected identity", async () => {
    const f = fixture();
    f.read.mockResolvedValue({
      deletions: [{ operationId: "not-an-id" }],
      canRetryDeletion: true,
    });
    await f.api.load();
    await f.api.retry(id, true);
    expect(f.retry).not.toHaveBeenCalled();
    expect(f.api.status.value).toBe("unavailable");
  });
  it("drops stale reads after invalidation or session change", async () => {
    const f = fixture();
    let done!: (v: unknown) => void;
    f.read.mockReturnValue(new Promise((r) => (done = r)));
    const work = f.api.load();
    f.revision.value++;
    done({
      administrative: [],
      deletions: [],
      deletionEvents: [],
      canRetryDeletion: true,
    });
    await work;
    expect(f.api.snapshot.value).toBeNull();
  });
});

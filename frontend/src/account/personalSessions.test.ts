import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createPersonalSessions } from "./personalSessions";

const row = { current: true, lastActiveAt: "2026-01-01T10:00:00Z" };

function fixture() {
  const scope = effectScope();
  const state = ref<"unknown" | "signedIn" | "signedOut">("signedIn");
  const email = ref<string | null>("member@example.org");
  const revision = ref(0);
  const offline = ref(false);
  const load = vi.fn<() => Promise<unknown>>();
  const overview = scope.run(() =>
    createPersonalSessions({ state, email }, load, revision, offline),
  )!;
  return { scope, state, email, revision, offline, load, overview };
}

describe("personal session snapshot", () => {
  it("only advertises revocation when the server returns an explicit capability, and clears it on a new session", async () => {
    const { scope, load, overview, revision } = fixture();
    try {
      load.mockResolvedValue({
        sessions: [row],
        truncated: false,
        canRevokeOthers: true,
      });
      await overview.refresh();
      expect(overview.canRevokeOthers.value).toBe(true);
      revision.value++;
      expect(overview.canRevokeOthers.value).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it.each([undefined, null, false, "true", 1])(
    "does not infer revocation capability from a missing or invalid flag: %j",
    async (canRevokeOthers) => {
      const { scope, load, overview } = fixture();
      try {
        load.mockResolvedValue({
          sessions: [row],
          truncated: false,
          canRevokeOthers,
        });
        await overview.refresh();
        expect(overview.canRevokeOthers.value).toBe(false);
      } finally {
        scope.stop();
      }
    },
  );

  it("only adopts contract fields, preserves truncation and never consumes extra session identifiers", async () => {
    const { scope, load, overview } = fixture();
    try {
      load.mockResolvedValue({
        sessions: [{ ...row, sessionId: "private-id", token: "private-token" }],
        truncated: true,
      });
      await overview.refresh();
      expect(overview.status.value).toBe("ready");
      expect(overview.rows.value).toEqual([row]);
      expect(overview.truncated.value).toBe(true);
    } finally {
      scope.stop();
    }
  });

  it.each([
    {
      sessions: [{ current: true, lastActiveAt: "invalid" }],
      truncated: false,
    },
    { sessions: [row, row], truncated: false },
    { sessions: [row], truncated: "false" },
    {
      sessions: Array.from({ length: 26 }, () => ({ ...row, current: false })),
      truncated: false,
    },
    null,
  ])("rejects malformed or oversized responses", async (response) => {
    const { scope, load, overview } = fixture();
    try {
      load.mockResolvedValue(response);
      await overview.refresh();
      expect(overview.status.value).toBe("unavailable");
      expect(overview.rows.value).toEqual([]);
      expect(overview.truncated.value).toBe(false);
    } finally {
      scope.stop();
    }
  });

  it("discards prior account data and an in-flight response when the session changes", async () => {
    const { scope, load, overview, revision, email } = fixture();
    try {
      let resolve!: (value: unknown) => void;
      load.mockImplementation(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
      const pending = overview.refresh();
      email.value = "replacement@example.org";
      revision.value++;
      resolve({ sessions: [row], truncated: true });
      await pending;
      expect(overview.rows.value).toEqual([]);
      expect(overview.truncated.value).toBe(false);
      expect(overview.status.value).toBe("idle");
    } finally {
      scope.stop();
    }
  });

  it("does not fetch or expose snapshots offline or without a signed-in account", async () => {
    const { scope, load, overview, offline, state } = fixture();
    try {
      load.mockResolvedValue({ sessions: [row], truncated: true });
      await overview.refresh();
      expect(overview.rows.value).toEqual([row]);
      offline.value = true;
      expect(overview.rows.value).toEqual([]);
      await overview.refresh();
      offline.value = false;
      state.value = "unknown";
      await overview.refresh();
      expect(load).toHaveBeenCalledOnce();
    } finally {
      scope.stop();
    }
  });
});

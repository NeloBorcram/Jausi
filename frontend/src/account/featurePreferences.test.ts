import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createFeaturePreferences } from "./featurePreferences";

const feature = "developer-preview";
const visible = (enabled = true, visibility = "VISIBLE_TOGGLEABLE") => ({
  tier: "FULL",
  features: [{ key: feature, visibility, enabled }],
});

function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<unknown>((done, failed) => {
    resolve = done;
    reject = failed;
  });
  return { promise, resolve, reject };
}

function fixture() {
  const scope = effectScope();
  const state = ref<"unknown" | "signedIn" | "signedOut">("signedIn");
  const email = ref<string | null>("member@example.org");
  const revision = ref(0);
  const offline = ref(false);
  const load = vi.fn<() => Promise<unknown>>();
  const save = vi.fn<(key: string, enabled: boolean) => Promise<unknown>>();
  const preferences = scope.run(() =>
    createFeaturePreferences({ state, email }, load, save, revision, offline),
  )!;
  return { scope, state, email, revision, offline, load, save, preferences };
}

describe("personal feature controls", () => {
  it("only displays server-approved features and their authoritative state", async () => {
    const f = fixture();
    try {
      f.load.mockResolvedValue(visible());
      await f.preferences.refresh();
      expect(f.preferences.status.value).toBe("ready");
      expect(f.preferences.tier.value).toBe("FULL");
      expect(f.preferences.features.value).toEqual(visible().features);
      expect(f.save).not.toHaveBeenCalled();
    } finally {
      f.scope.stop();
    }
  });

  it("treats a disabled or hidden server configuration as no available controls", async () => {
    const f = fixture();
    try {
      f.load.mockResolvedValue({ tier: null, features: [] });
      await f.preferences.refresh();
      expect(f.preferences.status.value).toBe("ready");
      expect(f.preferences.tier.value).toBeNull();
      expect(f.preferences.features.value).toEqual([]);
      await f.preferences.setEnabled(feature, true);
      expect(f.save).not.toHaveBeenCalled();
    } finally {
      f.scope.stop();
    }
  });

  it.each([
    null,
    { tier: "SUPERUSER", features: [] },
    { tier: "FULL", features: "developer-preview" },
    { ...visible(), accountId: 99 },
    {
      tier: "FULL",
      features: [{ key: feature, visibility: "HIDDEN", enabled: true }],
    },
    {
      tier: "FULL",
      features: [
        {
          key: "inventory-detailed",
          visibility: "VISIBLE_TOGGLEABLE",
          enabled: true,
        },
      ],
    },
    {
      tier: "FULL",
      features: [
        { key: feature, visibility: "VISIBLE_TOGGLEABLE", enabled: "true" },
      ],
    },
    { tier: "FULL", features: [...visible().features, ...visible().features] },
    { tier: null, features: visible().features },
    {
      tier: "FULL",
      features: [{ ...visible().features[0], roles: ["OWNER"] }],
    },
  ])(
    "rejects malformed, hidden or unregistered feature responses: %j",
    async (body) => {
      const f = fixture();
      try {
        f.load.mockResolvedValue(body);
        await f.preferences.refresh();
        expect(f.preferences.status.value).toBe("unavailable");
        expect(f.preferences.features.value).toEqual([]);
        expect(f.preferences.tier.value).toBeNull();
        await f.preferences.setEnabled(feature, true);
        expect(f.save).not.toHaveBeenCalled();
      } finally {
        f.scope.stop();
      }
    },
  );

  it("saves an explicit opt-out and re-enable without supplying any actor or tier", async () => {
    const f = fixture();
    try {
      f.load.mockResolvedValue(visible());
      f.save
        .mockResolvedValueOnce(visible(false))
        .mockResolvedValueOnce(visible(true));
      await f.preferences.refresh();
      await f.preferences.setEnabled(feature, false);
      expect(f.save).toHaveBeenNthCalledWith(1, feature, false);
      expect(f.preferences.features.value).toEqual(visible(false).features);
      await f.preferences.setEnabled(feature, true);
      expect(f.save).toHaveBeenNthCalledWith(2, feature, true);
      expect(f.preferences.features.value).toEqual(visible(true).features);
    } finally {
      f.scope.stop();
    }
  });

  it.each([true, false])(
    "cannot override a locked server state (%s)",
    async (enabled) => {
      const f = fixture();
      try {
        f.load.mockResolvedValue(visible(enabled, "VISIBLE_LOCKED"));
        await f.preferences.refresh();
        await f.preferences.setEnabled(feature, !enabled);
        await f.preferences.setEnabled("inventory-detailed", true);
        expect(f.save).not.toHaveBeenCalled();
        expect(f.preferences.features.value).toEqual(
          visible(enabled, "VISIBLE_LOCKED").features,
        );
      } finally {
        f.scope.stop();
      }
    },
  );

  it("does not optimistically enable a feature or submit duplicate writes", async () => {
    const f = fixture();
    try {
      const pending = deferred();
      f.load.mockResolvedValue(visible(false));
      f.save.mockReturnValue(pending.promise);
      await f.preferences.refresh();
      const saving = f.preferences.setEnabled(feature, true);
      expect(f.preferences.saving.value).toBe(true);
      expect(f.preferences.features.value[0].enabled).toBe(false);
      await f.preferences.setEnabled(feature, true);
      expect(f.save).toHaveBeenCalledOnce();
      pending.resolve(visible(true));
      await saving;
      expect(f.preferences.saving.value).toBe(false);
      expect(f.preferences.features.value[0].enabled).toBe(true);
    } finally {
      f.scope.stop();
    }
  });

  it.each(["malformed", "rejected"])(
    "never reports an uncertain save as success (%s)",
    async (mode) => {
      const f = fixture();
      try {
        f.load.mockResolvedValue(visible(false));
        if (mode === "malformed") f.save.mockResolvedValue({ success: true });
        else f.save.mockRejectedValue(new Error("unavailable"));
        await f.preferences.refresh();
        await f.preferences.setEnabled(feature, true);
        expect(f.preferences.status.value).toBe("unavailable");
        expect(f.preferences.features.value).toEqual([]);
        expect(f.preferences.saving.value).toBe(false);
      } finally {
        f.scope.stop();
      }
    },
  );

  it.each(["account", "same-email-session", "logout", "offline"])(
    "drops late reads and writes after %s changes",
    async (change) => {
      const f = fixture();
      try {
        const pending = deferred();
        f.load
          .mockResolvedValueOnce(visible(false))
          .mockReturnValueOnce(pending.promise);
        f.save.mockReturnValue(pending.promise);
        await f.preferences.refresh();
        const saving = f.preferences.setEnabled(feature, true);
        const reading = f.preferences.refresh();
        if (change === "account") f.email.value = "other@example.org";
        if (change === "same-email-session") f.revision.value++;
        if (change === "logout") f.state.value = "signedOut";
        if (change === "offline") f.offline.value = true;
        pending.resolve(visible(true));
        await Promise.all([saving, reading]);
        expect(f.preferences.features.value).toEqual([]);
        expect(f.preferences.tier.value).toBeNull();
        expect(f.preferences.status.value).toBe("idle");
        expect(f.preferences.saving.value).toBe(false);
      } finally {
        f.scope.stop();
      }
    },
  );

  it("cannot load or save offline, signed out, or before session resolution", async () => {
    const f = fixture();
    try {
      f.offline.value = true;
      await f.preferences.refresh();
      await f.preferences.setEnabled(feature, true);
      f.offline.value = false;
      f.state.value = "unknown";
      await f.preferences.refresh();
      f.state.value = "signedOut";
      await f.preferences.refresh();
      expect(f.load).not.toHaveBeenCalled();
      expect(f.save).not.toHaveBeenCalled();
      expect(f.preferences.features.value).toEqual([]);
    } finally {
      f.scope.stop();
    }
  });

  it("explicit invalidation drops state and in-flight work", async () => {
    const f = fixture();
    try {
      const pending = deferred();
      f.load.mockReturnValue(pending.promise);
      const reading = f.preferences.refresh();
      f.preferences.invalidate();
      pending.resolve(visible());
      await reading;
      expect(f.preferences.status.value).toBe("idle");
      expect(f.preferences.features.value).toEqual([]);
    } finally {
      f.scope.stop();
    }
  });
});

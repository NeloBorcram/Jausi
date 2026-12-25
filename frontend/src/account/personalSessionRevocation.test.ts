import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createPersonalSessionRevocation } from "./personalSessionRevocation";

function fixture() {
  const scope = effectScope();
  const state = ref<"unknown" | "signedIn" | "signedOut">("signedIn");
  const email = ref<string | null>("member@example.org");
  const revision = ref(0);
  const offline = ref(false);
  const available = ref(true);
  const revoke = vi.fn<() => Promise<unknown>>();
  const controls = scope.run(() =>
    createPersonalSessionRevocation(
      { state, email },
      revoke,
      revision,
      offline,
      available,
    ),
  )!;
  return {
    scope,
    state,
    email,
    revision,
    offline,
    available,
    revoke,
    controls,
  };
}

describe("confirmed app-local session revocation", () => {
  it("requires a separate confirmation and sends no account or session identifiers", async () => {
    const f = fixture();
    try {
      f.revoke.mockResolvedValue({ revokedCount: 2 });
      await f.controls.confirm();
      expect(f.revoke).not.toHaveBeenCalled();
      f.controls.requestConfirmation();
      expect(f.controls.status.value).toBe("confirming");
      expect(f.revoke).not.toHaveBeenCalled();
      await f.controls.confirm();
      expect(f.revoke.mock.calls).toEqual([[]]);
      expect(f.controls.status.value).toBe("success");
      expect(f.controls.revokedCount.value).toBe(2);
    } finally {
      f.scope.stop();
    }
  });

  it("cancel never dispatches, and another click on confirm cannot reuse a completed confirmation", async () => {
    const f = fixture();
    try {
      f.revoke.mockResolvedValue({ revokedCount: 0 });
      f.controls.requestConfirmation();
      f.controls.cancel();
      await f.controls.confirm();
      expect(f.revoke).not.toHaveBeenCalled();
      f.controls.requestConfirmation();
      await f.controls.confirm();
      await f.controls.confirm();
      expect(f.revoke).toHaveBeenCalledOnce();
      expect(f.controls.revokedCount.value).toBe(0);
    } finally {
      f.scope.stop();
    }
  });

  it("does not duplicate an in-flight mutation", async () => {
    const f = fixture();
    try {
      let finish!: (value: unknown) => void;
      f.revoke.mockImplementation(
        () => new Promise((resolve) => (finish = resolve)),
      );
      f.controls.requestConfirmation();
      const pending = f.controls.confirm();
      expect(f.controls.status.value).toBe("submitting");
      f.controls.requestConfirmation();
      f.controls.cancel();
      await f.controls.confirm();
      expect(f.revoke).toHaveBeenCalledOnce();
      finish({ revokedCount: 1 });
      await pending;
      expect(f.controls.status.value).toBe("success");
    } finally {
      f.scope.stop();
    }
  });

  it.each(["offline", "signedOut", "unknown", "noEmail", "unavailable"])(
    "cannot request or confirm a mutation while %s",
    async (blocked) => {
      const f = fixture();
      try {
        if (blocked === "offline") f.offline.value = true;
        if (blocked === "signedOut") f.state.value = "signedOut";
        if (blocked === "unknown") f.state.value = "unknown";
        if (blocked === "noEmail") f.email.value = null;
        if (blocked === "unavailable") f.available.value = false;
        f.controls.requestConfirmation();
        await f.controls.confirm();
        expect(f.controls.allowed.value).toBe(false);
        expect(f.controls.status.value).toBe("idle");
        expect(f.revoke).not.toHaveBeenCalled();
      } finally {
        f.scope.stop();
      }
    },
  );

  it.each(["email", "revision", "offline", "available", "logout"])(
    "invalidates an existing confirmation after %s changes",
    async (changed) => {
      const f = fixture();
      try {
        f.controls.requestConfirmation();
        if (changed === "email") f.email.value = "replacement@example.org";
        if (changed === "revision") f.revision.value++;
        if (changed === "offline") f.offline.value = true;
        if (changed === "available") f.available.value = false;
        if (changed === "logout") f.state.value = "signedOut";
        await f.controls.confirm();
        expect(f.controls.status.value).toBe("idle");
        expect(f.controls.revokedCount.value).toBeNull();
        expect(f.revoke).not.toHaveBeenCalled();
      } finally {
        f.scope.stop();
      }
    },
  );

  it.each(["email", "revision", "offline", "available", "logout", "dispose"])(
    "discards a late success after %s changes",
    async (changed) => {
      const f = fixture();
      try {
        let finish!: (value: unknown) => void;
        f.revoke.mockImplementation(
          () => new Promise((resolve) => (finish = resolve)),
        );
        f.controls.requestConfirmation();
        const pending = f.controls.confirm();
        if (changed === "email") f.email.value = "replacement@example.org";
        if (changed === "revision") f.revision.value++;
        if (changed === "offline") f.offline.value = true;
        if (changed === "available") f.available.value = false;
        if (changed === "logout") f.state.value = "signedOut";
        if (changed === "dispose") f.controls.invalidate();
        finish({ revokedCount: 3 });
        await pending;
        expect(f.controls.status.value).toBe("idle");
        expect(f.controls.revokedCount.value).toBeNull();
      } finally {
        f.scope.stop();
      }
    },
  );

  it.each([
    null,
    {},
    { revokedCount: -1 },
    { revokedCount: 101 },
    { revokedCount: 1.5 },
    { revokedCount: true },
    { revokedCount: "1" },
  ])("does not turn a malformed result into success: %j", async (payload) => {
    const f = fixture();
    try {
      f.revoke.mockResolvedValue(payload);
      f.controls.requestConfirmation();
      await f.controls.confirm();
      expect(f.controls.status.value).toBe("unavailable");
      expect(f.controls.revokedCount.value).toBeNull();
      await f.controls.confirm();
      expect(f.revoke).toHaveBeenCalledOnce();
    } finally {
      f.scope.stop();
    }
  });

  it("leaves uncertain failures unconfirmed, with no automatic retry", async () => {
    const f = fixture();
    try {
      f.revoke.mockRejectedValue(
        new Error("synthetic private provider detail"),
      );
      f.controls.requestConfirmation();
      await f.controls.confirm();
      expect(f.controls.status.value).toBe("unavailable");
      expect(f.controls.revokedCount.value).toBeNull();
      await f.controls.confirm();
      expect(f.revoke).toHaveBeenCalledOnce();
    } finally {
      f.scope.stop();
    }
  });

  it("does not replace a new session's state with an old request failure", async () => {
    const f = fixture();
    try {
      let reject!: (error: Error) => void;
      f.revoke.mockImplementation(
        () => new Promise((_, fail) => (reject = fail)),
      );
      f.controls.requestConfirmation();
      const pending = f.controls.confirm();
      f.revision.value++;
      reject(new Error("synthetic old-session failure"));
      await pending;
      expect(f.controls.status.value).toBe("idle");
      expect(f.controls.revokedCount.value).toBeNull();
    } finally {
      f.scope.stop();
    }
  });
});

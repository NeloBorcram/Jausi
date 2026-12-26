import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createPreferenceWizard } from "./preferenceWizard";
import type { SessionState } from "./useSession";

function fixture() {
  const scope = effectScope();
  const state = ref<SessionState>("signedIn");
  const email = ref<string | null>("member@example.org");
  const accountId = ref<string | null>("42");
  const revision = ref(1);
  const offline = ref(false);
  const dismissed = ref<number | null>(null);
  const load = vi.fn<() => Promise<unknown>>();
  const verify = vi.fn<() => Promise<unknown>>();
  verify.mockResolvedValue({ accountId: "42", email: "member@example.org" });
  const wizard = scope.run(() =>
    createPreferenceWizard(
      { state, email, accountId },
      load,
      verify,
      revision,
      offline,
      dismissed,
    ),
  )!;
  return {
    scope,
    state,
    email,
    accountId,
    revision,
    offline,
    dismissed,
    load,
    verify,
    wizard,
  };
}

describe("optional preference wizard exposure", () => {
  it.each([
    undefined,
    null,
    {},
    { preferenceWizard: false },
    { preferenceWizard: "true" },
  ])("does not display absent or non-authoritative hint: %j", async (hint) => {
    const f = fixture();
    f.load.mockResolvedValue(hint);
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });
  it("only opens from authoritative, current online account exposure; dismiss is session-only", async () => {
    const f = fixture();
    f.load.mockResolvedValue({
      developerPreview: false,
      preferenceWizard: true,
    });
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(true);
    f.wizard.dismiss();
    expect(f.wizard.visible.value).toBe(false);
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });
  it("rejects a mismatched account confirmation", async () => {
    const f = fixture();
    f.load.mockResolvedValue({
      developerPreview: false,
      preferenceWizard: true,
    });
    f.verify.mockResolvedValue({ accountId: "99", email: "other@example.org" });
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });
  it("invalidates an in-flight hint after changing accounts", async () => {
    const f = fixture();
    let resolve!: (value: unknown) => void;
    f.load.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const refresh = f.wizard.refresh();
    f.revision.value++;
    f.accountId.value = "99";
    resolve({ developerPreview: false, preferenceWizard: true });
    await refresh;
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });
  it("closes immediately when offline", async () => {
    const f = fixture();
    f.load.mockResolvedValue({
      developerPreview: false,
      preferenceWizard: true,
    });
    await f.wizard.refresh();
    f.offline.value = true;
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });
  it.each([
    { developerPreview: false, preferenceWizard: false },
    { developerPreview: "false", preferenceWizard: true },
    [{ developerPreview: false, preferenceWizard: true }],
  ])("rejects malformed or explicitly disabled exposure: %j", async (hint) => {
    const f = fixture();
    f.load.mockResolvedValue(hint);
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);
    expect(f.verify).not.toHaveBeenCalled();
    f.scope.stop();
  });

  it.each([
    null,
    [],
    { accountId: "42", email: "other@example.org" },
    { accountId: "43", email: "member@example.org" },
  ])("rejects malformed or mismatched session proof: %j", async (proof) => {
    const f = fixture();
    f.load.mockResolvedValue({
      developerPreview: false,
      preferenceWizard: true,
    });
    f.verify.mockResolvedValue(proof);
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });

  it("does not fetch an exposure when session identity is missing or invalid", async () => {
    const f = fixture();
    f.email.value = null;
    await f.wizard.refresh();
    f.email.value = "member@example.org";
    f.accountId.value = "01";
    await f.wizard.refresh();
    f.accountId.value = "42";
    f.state.value = "signedOut";
    await f.wizard.refresh();
    expect(f.load).not.toHaveBeenCalled();
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });

  it("rejects late session confirmation after dismissal and fails closed on network errors", async () => {
    const f = fixture();
    f.load.mockRejectedValueOnce(new Error("network unavailable"));
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);
    f.load.mockResolvedValue({
      developerPreview: false,
      preferenceWizard: true,
    });
    f.verify.mockRejectedValueOnce(new Error("session unavailable"));
    await f.wizard.refresh();
    expect(f.wizard.visible.value).toBe(false);

    let resolve!: (value: unknown) => void;
    f.verify.mockReturnValue(new Promise((done) => (resolve = done)));
    const confirming = f.wizard.refresh();
    await Promise.resolve();
    f.wizard.dismiss();
    resolve({ accountId: "42", email: "member@example.org" });
    await confirming;
    expect(f.wizard.visible.value).toBe(false);
    f.scope.stop();
  });
});

import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import type { SessionState } from "./useSession";
import {
  createExperiencePathHints,
  parseExperiencePathHints,
} from "./experiencePaths";

const envelope = (flags: unknown) => ({
  developerPreview: false,
  experienceFlags: flags,
});
function fixture() {
  const scope = effectScope();
  const state = ref<SessionState>("signedIn");
  const email = ref<string | null>("member@example.org");
  const accountId = ref<string | null>("42");
  const revision = ref(1);
  const offline = ref(false);
  const load = vi.fn<() => Promise<unknown>>();
  const verify = vi.fn<() => Promise<unknown>>();
  verify.mockResolvedValue({ accountId: "42", email: "member@example.org" });
  const hints = scope.run(() =>
    createExperiencePathHints(
      { state, email, accountId },
      load,
      verify,
      revision,
      offline,
    ),
  )!;
  return {
    scope,
    state,
    email,
    accountId,
    revision,
    offline,
    load,
    verify,
    hints,
  };
}

describe("non-sensitive optional experience path hints", () => {
  it("uses explicit registered booleans only and preserves legacy responses", () => {
    expect(
      parseExperiencePathHints(
        envelope({
          "starter-catalog": false,
          "starter-variants": true,
          operations: true,
        }),
      ),
    ).toEqual({ "starter-catalog": false, "starter-variants": true });
    expect(parseExperiencePathHints({ developerPreview: false })).toEqual({});
    expect(
      parseExperiencePathHints(envelope({ "starter-variants": "true" })),
    ).toBeNull();
    expect(parseExperiencePathHints(envelope(null))).toBeNull();
    expect(parseExperiencePathHints({})).toBeNull();
  });
  it("keeps shopping off until its own verified opt-in and hides it on account change", async () => {
    const f = fixture();
    expect(f.hints.visible("shopping-list")).toBe(false);
    f.load.mockResolvedValue(envelope({ "shopping-list": true }));
    await f.hints.refresh();
    expect(f.hints.visible("shopping-list")).toBe(true);
    f.accountId.value = "99";
    expect(f.hints.visible("shopping-list")).toBe(false);
    f.scope.stop();
  });
  it("keeps household invitations off until verified for the current identity", async () => {
    const f = fixture();
    expect(f.hints.visible("household")).toBe(false);
    f.load.mockResolvedValue(
      envelope({ "shopping-list": true, household: true }),
    );
    await f.hints.refresh();
    expect(f.hints.visible("household")).toBe(true);
    f.accountId.value = "99";
    expect(f.hints.visible("household")).toBe(false);
    f.scope.stop();
  });
  it("applies explicit false for each independent path only after verifying current identity", async () => {
    const f = fixture();
    f.load.mockResolvedValue(
      envelope({ "starter-variants": false, "starter-pantry-matching": true }),
    );
    await f.hints.refresh();
    expect(f.verify).toHaveBeenCalledTimes(1);
    expect(f.hints.visible("starter-variants")).toBe(false);
    expect(f.hints.visible("starter-catalog")).toBe(true);
    expect(f.hints.visible("starter-pantry-matching")).toBe(true);
    f.scope.stop();
  });
  it("retains a same-session confirmed denial on failed refresh", async () => {
    const f = fixture();
    f.load
      .mockResolvedValueOnce(envelope({ "pantry-quick-start": false }))
      .mockRejectedValueOnce(new Error("network"));
    await f.hints.refresh();
    await f.hints.refresh();
    expect(f.hints.visible("pantry-quick-start")).toBe(false);
    f.load.mockResolvedValueOnce({ developerPreview: false });
    await f.hints.refresh();
    expect(f.hints.visible("pantry-quick-start")).toBe(true);
    f.scope.stop();
  });
  it("does not adopt a late previous-account response", async () => {
    const f = fixture();
    let resolve!: (value: unknown) => void;
    f.load.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const refresh = f.hints.refresh();
    f.revision.value++;
    f.accountId.value = "99";
    resolve(envelope({ "starter-catalog": false }));
    await refresh;
    expect(f.hints.visible("starter-catalog")).toBe(true);
    f.scope.stop();
  });
  it("rejects a mismatched account proof and invalidates on connection change", async () => {
    const f = fixture();
    f.load.mockResolvedValue(envelope({ "starter-catalog": false }));
    f.verify.mockResolvedValueOnce({
      accountId: "99",
      email: "other@example.org",
    });
    await f.hints.refresh();
    expect(f.hints.visible("starter-catalog")).toBe(true);
    await f.hints.refresh();
    expect(f.hints.visible("starter-catalog")).toBe(false);
    f.offline.value = true;
    expect(f.hints.visible("starter-catalog")).toBe(true);
    f.scope.stop();
  });
});

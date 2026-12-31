import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import type { SessionState } from "./useSession";
import { createSessionContext, FEATURE_TTL_MS } from "./sessionContext";

function fixture() {
  const scope = effectScope();
  const state = ref<SessionState>("signedIn");
  const email = ref<string | null>("member@example.invalid");
  const accountId = ref<string | null>("42");
  const revision = ref(1);
  const offline = ref(false);
  const change = ref(0);
  let now = 0;
  const envelope = {
    developerPreview: false,
    experienceFlags: { "shopping-list": true },
  };
  const load = vi.fn<() => Promise<unknown>>().mockResolvedValue(envelope);
  const verify = vi.fn<() => Promise<unknown>>().mockResolvedValue({
    accountId: "42",
    email: "member@example.invalid",
  });
  const context = scope.run(() =>
    createSessionContext(
      { state, email, accountId },
      revision,
      offline,
      change,
      load,
      verify,
      () => now,
    ),
  )!;
  return {
    scope,
    context,
    state,
    email,
    accountId,
    revision,
    offline,
    change,
    load,
    verify,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("shared verified session context", () => {
  it("shares a single feature request and live identity proof across consumers for five minutes", async () => {
    const f = fixture();
    await Promise.all([
      f.context.refresh(),
      f.context.refresh(),
      f.context.refresh(),
    ]);
    expect(f.load).toHaveBeenCalledTimes(1);
    expect(f.verify).toHaveBeenCalledTimes(1);
    expect(f.context.exposure.value?.experienceFlags).toEqual({
      "shopping-list": true,
    });
    f.advance(FEATURE_TTL_MS - 1);
    await f.context.refresh();
    expect(f.load).toHaveBeenCalledTimes(1);
    f.advance(1);
    await f.context.refresh();
    expect(f.load).toHaveBeenCalledTimes(2);
    expect(f.verify).toHaveBeenCalledTimes(2);
    f.scope.stop();
  });

  it("rejects a mismatched live identity proof even with a claimed identifier in the hint", async () => {
    const f = fixture();
    f.load.mockResolvedValueOnce({
      developerPreview: false,
      preferenceWizard: true,
    });
    await f.context.refresh();
    expect(f.verify).toHaveBeenCalledTimes(1);
    f.change.value++;
    f.load.mockResolvedValueOnce({ accountId: "42", developerPreview: false });
    f.verify.mockResolvedValueOnce({
      accountId: "99",
      email: "other@example.invalid",
    });
    await f.context.refresh();
    expect(f.context.exposure.value).toBeNull();
    expect(f.verify).toHaveBeenCalledTimes(2);
    f.scope.stop();
  });

  it("clears immediately on mutation, disconnect and account change", async () => {
    const f = fixture();
    await f.context.refresh();
    f.change.value++;
    expect(f.context.exposure.value).toBeNull();
    await f.context.refresh();
    expect(f.load).toHaveBeenCalledTimes(2);
    f.offline.value = true;
    expect(f.context.exposure.value).toBeNull();
    await f.context.refresh();
    expect(f.load).toHaveBeenCalledTimes(2);
    f.offline.value = false;
    await f.context.refresh();
    f.accountId.value = "99";
    expect(f.context.exposure.value).toBeNull();
    f.scope.stop();
  });

  it("does not revive an invalidated response or grant after malformed data", async () => {
    const f = fixture();
    let done!: (value: unknown) => void;
    f.load.mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve;
      }),
    );
    const pending = f.context.refresh();
    f.revision.value++;
    done({ accountId: "42", developerPreview: false, preferenceWizard: true });
    await pending;
    expect(f.context.exposure.value).toBeNull();
    f.load.mockResolvedValueOnce({ accountId: "42", developerPreview: "true" });
    await f.context.refresh();
    expect(f.context.exposure.value).toBeNull();
    f.scope.stop();
  });
});

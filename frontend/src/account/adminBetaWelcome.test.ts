import { describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createAdminBetaWelcome, parseWelcomeStatus } from "./adminBetaWelcome";

const ID = "00000000-0000-4000-8000-000000000001";
const TIME = "2026-12-27T09:00:00Z";
const empty = {
  member: true,
  relayConfigured: true,
  canSend: true,
  requiresConfirmation: false,
  retryAfter: null,
  lastAttempt: null,
};
const accepted = {
  ...empty,
  requiresConfirmation: true,
  lastAttempt: { attemptedAt: TIME, outcome: "ACCEPTED" },
};

function fixture(initial: unknown = empty) {
  const scope = effectScope();
  const target = ref(7);
  const allowed = ref(true);
  const enabled = ref(true);
  const revision = ref(0);
  const api = {
    status: vi.fn().mockResolvedValue(initial),
    send: vi.fn().mockResolvedValue(accepted),
  };
  const state = scope.run(() =>
    createAdminBetaWelcome(target, allowed, enabled, revision, api, () => ID),
  )!;
  return { scope, target, allowed, enabled, revision, api, state };
}

describe("beta welcome email status", () => {
  it("shows only parsed status and requires a fresh explicit confirmation to resend", async () => {
    const { state, scope, api } = fixture(accepted);
    await state.refresh();
    expect(state.snapshot.value?.lastAttempt?.outcome).toBe("ACCEPTED");
    expect(state.canSend.value).toBe(false);
    await state.send();
    expect(api.send).not.toHaveBeenCalled();
    state.confirmDuplicate.value = true;
    expect(state.canSend.value).toBe(true);
    await state.send();
    expect(api.send).toHaveBeenCalledWith(7, {
      requestId: ID,
      confirmDuplicate: true,
    });
    expect(state.confirmDuplicate.value).toBe(false);
    expect(state.canSend.value).toBe(false);
    scope.stop();
  });

  it("sends an initial request exactly once and never retries an unconfirmed response", async () => {
    const { state, scope, api } = fixture();
    api.send.mockResolvedValue(null);
    await state.refresh();
    await Promise.all([state.send(), state.send()]);
    expect(api.send).toHaveBeenCalledOnce();
    expect(api.send).toHaveBeenCalledWith(7, {
      requestId: ID,
      confirmDuplicate: false,
    });
    expect(state.phase.value).toBe("unconfirmed");
    expect(state.snapshot.value).toBeNull();
    expect(state.canSend.value).toBe(false);
    await state.send();
    expect(api.send).toHaveBeenCalledOnce();
    scope.stop();
  });

  it("won't send when relay disabled, account disabled, membership removed or cooldown active", async () => {
    const { state, scope, enabled, api } = fixture({
      ...empty,
      relayConfigured: false,
      canSend: false,
    });
    await state.refresh();
    expect(state.snapshot.value?.relayConfigured).toBe(false);
    expect(state.canSend.value).toBe(false);
    api.status.mockResolvedValue({ ...empty, member: false, canSend: false });
    await state.refresh();
    expect(state.canSend.value).toBe(false);
    api.status.mockResolvedValue({
      ...accepted,
      canSend: false,
      retryAfter: TIME,
    });
    await state.refresh();
    state.confirmDuplicate.value = true;
    expect(state.canSend.value).toBe(false);
    api.status.mockResolvedValue(empty);
    enabled.value = false;
    await state.refresh();
    expect(state.canSend.value).toBe(false);
    await state.send();
    expect(api.send).not.toHaveBeenCalled();
    scope.stop();
  });

  it("discards pending results when permission, account or session changes", async () => {
    const { state, scope, allowed, target, revision, api } = fixture();
    await state.refresh();
    let resolve!: (value: unknown) => void;
    api.send.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const operation = state.send();
    revision.value++;
    expect(state.snapshot.value).toBeNull();
    resolve(accepted);
    await operation;
    expect(state.snapshot.value).toBeNull();
    await state.refresh();
    target.value = 8;
    expect(state.snapshot.value).toBeNull();
    allowed.value = false;
    await state.refresh();
    expect(state.canSend.value).toBe(false);
    scope.stop();
  });

  it("rejects malformed or contradictory results; strips unexpected private fields", () => {
    expect(parseWelcomeStatus({ ...empty, member: false })).toBeNull();
    expect(
      parseWelcomeStatus({ ...empty, lastAttempt: accepted.lastAttempt }),
    ).toBeNull();
    expect(
      parseWelcomeStatus({
        ...empty,
        lastAttempt: { outcome: "DELIVERED", attemptedAt: TIME },
      }),
    ).toBeNull();
    expect(
      parseWelcomeStatus({
        ...accepted,
        lastAttempt: { ...accepted.lastAttempt, attemptedAt: "invalid" },
      }),
    ).toBeNull();
    expect(
      parseWelcomeStatus({
        ...accepted,
        email: "private@example.test",
        lastAttempt: { ...accepted.lastAttempt, smtp: "secret" },
      }),
    ).toEqual(accepted);
  });
});

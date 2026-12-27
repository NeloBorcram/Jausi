import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../account/useSession";
import {
  stageVariantDraft,
  consumeVariantDraft,
  discardVariantDraft,
} from "./variantDraftHandoff";

const draft = {
  name: "Private recipe – alternative",
  instructions: "Private preparation",
  servings: null,
  minutes: 20,
  ingredients: [{ ingredientId: 238, name: "Soy mince", quantity: "250 g" }],
};
beforeEach(() => {
  vi.useFakeTimers();
  resetSession();
  confirmAccount("cook@example.test", null, "7");
});
afterEach(() => {
  discardVariantDraft();
  resetSession();
  vi.useRealTimers();
});

describe("one-use variant draft handoff", () => {
  it("returns an isolated copy solely to the intentional create flow", () => {
    expect(stageVariantDraft(draft)).toBe(true);
    const taken = consumeVariantDraft("copy");
    expect(taken).toEqual(draft);
    taken!.ingredients[0]!.quantity = "modified";
    expect(draft.ingredients[0]?.quantity).toBe("250 g");
    expect(consumeVariantDraft("copy")).toBeUndefined();
  });
  it("ordinary create navigation and logout discard pending input", () => {
    stageVariantDraft(draft);
    expect(consumeVariantDraft(undefined)).toBeUndefined();
    expect(consumeVariantDraft("copy")).toBeUndefined();
    stageVariantDraft(draft);
    resetSession();
    confirmAccount("other@example.test", null, "8");
    expect(consumeVariantDraft("copy")).toBeUndefined();
  });
  it("fresh login to the same account and expiry invalidate any private handoff", () => {
    stageVariantDraft(draft);
    sessionRevision.value++;
    expect(consumeVariantDraft("copy")).toBeUndefined();
    stageVariantDraft(draft);
    vi.advanceTimersByTime(120001);
    expect(consumeVariantDraft("copy")).toBeUndefined();
  });
  it("does not stage private input without a verified account", () => {
    resetSession();
    expect(stageVariantDraft(draft)).toBe(false);
    expect(consumeVariantDraft("copy")).toBeUndefined();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { confirmAccount, resetSession } from "../account/useSession";
import { isOffline, request } from "../api/client";
import { TOMATENREIS, apiError, ok } from "./testData";
import type { Recipe } from "./types";
import { useSectionSave } from "./useSectionSave";

// The account is checked before a section of the recipe page is written (#241).

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const OWNER = "anna@example.test";
const OTHER = "ben@example.test";

function answer(...results: unknown[]): void {
  for (const result of results) {
    requestMock.mockResolvedValueOnce(result as never);
  }
}

function paths(): string[] {
  return requestMock.mock.calls.map(([method, path]) => `${method} ${path}`);
}

function sections() {
  const recipe = ref<Recipe | null>(TOMATENREIS);
  const dirty = ref(true);
  return useSectionSave(7, recipe, dirty as never);
}

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
  isOffline.value = false;
  confirmAccount(OWNER);
});

describe("account check before saving a section", () => {
  it("saves after the server confirmed the same account", async () => {
    const saved = { ...TOMATENREIS, name: "Neu" };
    answer(ok({ email: OWNER }), ok(saved));
    const s = sections();

    expect(await s.save({ name: "Neu" })).toEqual({
      kind: "saved",
      recipe: saved,
    });

    expect(paths()).toEqual(["get /session", "put /recipes/{id}"]);
    expect(s.otherAccount.value).toBe(false);
  });

  it("writes nothing when another account is signed in", async () => {
    answer(ok({ email: OTHER }));
    const s = sections();

    expect(await s.save({ name: "Neu" })).toEqual({ kind: "otherAccount" });

    expect(paths()).toEqual(["get /session"]);
    expect(s.otherAccount.value).toBe(true);
    expect(s.saving.value).toBe(false);
  });

  it("clears the notice when the next save is by the owner again", async () => {
    answer(ok({ email: OTHER }), ok({ email: OWNER }), ok(TOMATENREIS));
    const s = sections();

    await s.save({ name: "Neu" });
    expect(s.otherAccount.value).toBe(true);
    expect((await s.save({ name: "Neu" })).kind).toBe("saved");

    expect(s.otherAccount.value).toBe(false);
  });

  it("writes nothing and reports signed out when the check answers 401", async () => {
    answer(apiError(401, "UNAUTHENTICATED"));
    const s = sections();

    expect(await s.save({ name: "Neu" })).toEqual({ kind: "signedOut" });

    expect(paths()).toEqual(["get /session"]);
    expect(s.signedOut.value).toBe(true);
    expect(s.otherAccount.value).toBe(false);
  });

  it("writes nothing without a connection", async () => {
    answer({ ok: false, kind: "offline" });
    const s = sections();

    expect(await s.save({ name: "Neu" })).toEqual({
      kind: "failed",
      failure: { kind: "offline" },
    });

    expect(paths()).toEqual(["get /session"]);
  });
});

import { describe, expect, it, vi } from "vitest";
import { request, UNREACHABLE_STATUS, type ApiResult } from "../api/client";
import { usePantry } from "../pantry/usePantry";
import { toFailure } from "./failure";

// Failure translation (D3, #184): the recipe composables and the pantry share one mapping.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

type Failed = Extract<ApiResult<unknown>, { ok: false }>;

const error = (status: number): Failed => ({
  ok: false,
  kind: "error",
  status,
  error: { code: "UNKNOWN", fields: [] },
});
const offline: Failed = { ok: false, kind: "offline" };

const unreachable = [...UNREACHABLE_STATUS];

describe("toFailure", () => {
  it("no connection becomes offline", () => {
    expect(toFailure(offline)).toEqual({ kind: "offline" });
  });

  it.each(unreachable)("proxy status %i counts as offline", (status) => {
    expect(toFailure(error(status))).toEqual({ kind: "offline" });
  });

  it.each([400, 401, 404, 500])("status %i keeps its error", (status) => {
    const failed = error(status);
    expect(toFailure(failed)).toEqual({
      kind: "error",
      error: { code: "UNKNOWN", fields: [] },
    });
  });
});

describe("pantry failure uses the same translation", () => {
  const all: [string, Failed][] = [
    ["offline", offline],
    ...unreachable.map((s): [string, Failed] => [`status ${s}`, error(s)]),
    ...[400, 401, 404, 500].map((s): [string, Failed] => [
      `status ${s}`,
      error(s),
    ]),
  ];

  it.each(all)("load with %s", async (_name, failed) => {
    vi.mocked(request).mockResolvedValue(failed as never);
    const pantry = usePantry();

    await pantry.load();

    expect(pantry.failure.value).toEqual(toFailure(failed));
  });
});

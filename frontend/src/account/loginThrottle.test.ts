import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { resetSession, useSession } from "./useSession";

// Issue #34: login throttling. POST /session answers 429 TOO_MANY_ATTEMPTS after five failures.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
});

describe("login throttling (issue #34)", () => {
  it("reports a 429 TOO_MANY_ATTEMPTS answer as an error outcome without signing in", async () => {
    requestMock.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 429,
      error: { code: "TOO_MANY_ATTEMPTS", fields: [] },
    } as ApiResult<unknown> as never);
    const session = useSession();

    const outcome = await session.login("anna@example.org", "correct-horse-1");

    expect(outcome).toEqual({
      ok: false,
      kind: "error",
      code: "TOO_MANY_ATTEMPTS",
      fields: {},
    });
    expect(session.email.value).toBeNull();
  });
});

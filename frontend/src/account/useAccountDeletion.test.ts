import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { useAccountDeletion } from "./useAccountDeletion";
import { onSignOut, resetSession, useSession } from "./useSession";

// US-26 (issue #13): delete the account with password and a separate confirmation.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

function answer(result: ApiResult<unknown>): void {
  requestMock.mockResolvedValueOnce(result as never);
}

async function setup() {
  const session = useSession();
  answer({ ok: true, data: { email: "lena@example.org" } });
  await session.login("lena@example.org", "secret123");
  requestMock.mockClear();
  const cleanup = vi.fn();
  onSignOut(cleanup);
  return { session, cleanup, deletion: useAccountDeletion() };
}

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
});

describe("account deletion (US-26)", () => {
  it("AK 1: password, then confirmation, then DELETE /account with the password", async () => {
    const { deletion } = await setup();
    expect(deletion.step.value).toBe("idle");
    deletion.start();
    expect(deletion.step.value).toBe("password");

    expect(deletion.submitPassword("secret123")).toEqual({ ok: true });
    expect(deletion.step.value).toBe("confirm");
    expect(requestMock).not.toHaveBeenCalled();

    answer({ ok: true, data: undefined });
    const outcome = await deletion.confirm();

    expect(requestMock).toHaveBeenCalledWith("delete", "/account", {
      body: { password: "secret123" },
    });
    expect(outcome).toEqual({ ok: true });
  });

  it("AK 1: success signs out and clears everything cached on the device", async () => {
    const { session, cleanup, deletion } = await setup();
    deletion.start();
    deletion.submitPassword("secret123");
    answer({ ok: true, data: undefined });

    await deletion.confirm();

    expect(session.email.value).toBeNull();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(deletion.step.value).toBe("idle");
  });

  it("requires a password: an empty one is REQUIRED on the password field and sends nothing", async () => {
    const { deletion } = await setup();
    deletion.start();

    const outcome = deletion.submitPassword("");

    expect(outcome).toEqual({
      ok: false,
      kind: "error",
      code: "VALIDATION",
      fields: { password: "REQUIRED" },
    });
    expect(deletion.step.value).toBe("password");
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("AK 2: cancelling at the confirmation leaves the account unchanged and sends nothing", async () => {
    const { session, cleanup, deletion } = await setup();
    deletion.start();
    deletion.submitPassword("secret123");

    deletion.cancel();

    expect(deletion.step.value).toBe("idle");
    expect(requestMock).not.toHaveBeenCalled();
    expect(session.email.value).toBe("lena@example.org");
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("AK 2: cancelling at the password step also changes nothing", async () => {
    const { session, deletion } = await setup();
    deletion.start();

    deletion.cancel();

    expect(deletion.step.value).toBe("idle");
    expect(requestMock).not.toHaveBeenCalled();
    expect(session.email.value).toBe("lena@example.org");
  });

  it("AK 3: a wrong password is WRONG_PASSWORD on the password field; the account stays", async () => {
    const { session, cleanup, deletion } = await setup();
    deletion.start();
    deletion.submitPassword("wrong");
    answer({
      ok: false,
      kind: "error",
      status: 400,
      error: {
        code: "VALIDATION",
        fields: [{ field: "password", reason: "WRONG_PASSWORD" }],
      },
    });

    const outcome = await deletion.confirm();

    expect(outcome).toEqual({
      ok: false,
      kind: "error",
      code: "VALIDATION",
      fields: { password: "WRONG_PASSWORD" },
    });
    expect(deletion.step.value).toBe("password");
    expect(session.email.value).toBe("lena@example.org");
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("NFR-04: offline keeps the account and the signed-in state", async () => {
    const { session, cleanup, deletion } = await setup();
    deletion.start();
    deletion.submitPassword("secret123");
    answer({ ok: false, kind: "offline" });

    const outcome = await deletion.confirm();

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(session.email.value).toBe("lena@example.org");
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("confirm without a prior password step sends nothing", async () => {
    const { deletion } = await setup();

    const outcome = await deletion.confirm();

    expect(outcome.ok).toBe(false);
    expect(requestMock).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import {
  onSignOut,
  resetSession,
  useSession,
  type AccountOutcome,
} from "./useSession";

// US-23 (issue #11) and US-24 (issue #12): register, login, logout against a mocked API client.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

function answer(result: ApiResult<unknown>): void {
  requestMock.mockResolvedValueOnce(result as never);
}

function signedIn(email: string): void {
  answer({ ok: true, data: { email } });
}

function failure(
  status: number,
  code: string,
  fields: { field: string; reason: string }[] = [],
): ApiResult<unknown> {
  return {
    ok: false,
    kind: "error",
    status,
    error: { code, fields },
  } as ApiResult<unknown>;
}

function fieldsOf(outcome: AccountOutcome): Record<string, string> {
  if (outcome.ok || outcome.kind !== "error") throw new Error("no field error");
  return outcome.fields;
}

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
});

describe("register (US-23)", () => {
  it("AK 1: creates the account and signs the person in with the normalized e-mail", async () => {
    const session = useSession();
    signedIn("lena@example.org");

    const outcome = await session.register("Lena@example.org", "secret123");

    expect(requestMock).toHaveBeenCalledWith("post", "/account", {
      body: { email: "Lena@example.org", password: "secret123" },
    });
    expect(outcome).toEqual({ ok: true });
    expect(session.email.value).toBe("lena@example.org");
  });

  it("AK 2: a duplicate e-mail stays signed out and is reported on the e-mail field", async () => {
    const session = useSession();
    answer(failure(409, "CONFLICT"));

    const outcome = await session.register("LENA@example.org", "secret123");

    expect(outcome.ok).toBe(false);
    expect(fieldsOf(outcome)).toEqual({ email: "DUPLICATE" });
    expect(session.email.value).toBeNull();
  });

  it("AK 3: an invalid e-mail is reported on the e-mail field", async () => {
    const session = useSession();
    answer(
      failure(400, "VALIDATION", [{ field: "email", reason: "INVALID_EMAIL" }]),
    );

    const outcome = await session.register("lena", "secret123");

    expect(fieldsOf(outcome)).toEqual({ email: "INVALID_EMAIL" });
    expect(session.email.value).toBeNull();
  });

  it("AK 3: a password shorter than 8 characters is reported on the password field", async () => {
    const session = useSession();
    answer(
      failure(400, "VALIDATION", [{ field: "password", reason: "TOO_SHORT" }]),
    );

    const outcome = await session.register("lena@example.org", "short");

    expect(fieldsOf(outcome)).toEqual({ password: "TOO_SHORT" });
    expect(session.email.value).toBeNull();
  });

  it("AK 3: several field errors are all reported on their own fields", async () => {
    const session = useSession();
    answer(
      failure(400, "VALIDATION", [
        { field: "email", reason: "REQUIRED" },
        { field: "password", reason: "REQUIRED" },
      ]),
    );

    const outcome = await session.register("", "");

    expect(fieldsOf(outcome)).toEqual({
      email: "REQUIRED",
      password: "REQUIRED",
    });
  });

  it("NFR-04: offline is reported as offline and nobody is signed in", async () => {
    const session = useSession();
    answer({ ok: false, kind: "offline" });

    const outcome = await session.register("lena@example.org", "secret123");

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(session.email.value).toBeNull();
  });
});

describe("login (US-24)", () => {
  it("signs the person in with the e-mail from the response", async () => {
    const session = useSession();
    signedIn("lena@example.org");

    const outcome = await session.login("lena@example.org", "secret123");

    expect(requestMock).toHaveBeenCalledWith("post", "/session", {
      body: { email: "lena@example.org", password: "secret123" },
    });
    expect(outcome).toEqual({ ok: true });
    expect(session.email.value).toBe("lena@example.org");
  });

  it("AK 2: a failed login gives one generic error that names no field", async () => {
    const session = useSession();
    answer(failure(401, "LOGIN_FAILED"));
    const wrongPassword = await session.login("lena@example.org", "wrong");
    answer(failure(401, "LOGIN_FAILED"));
    const unknownEmail = await session.login("nobody@example.org", "secret123");

    expect(wrongPassword).toEqual({
      ok: false,
      kind: "error",
      code: "LOGIN_FAILED",
      fields: {},
    });
    expect(unknownEmail).toEqual(wrongPassword);
    expect(session.email.value).toBeNull();
  });

  it("NFR-04: offline is reported as offline and nobody is signed in", async () => {
    const session = useSession();
    answer({ ok: false, kind: "offline" });

    const outcome = await session.login("lena@example.org", "secret123");

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(session.email.value).toBeNull();
  });
});

describe("load (US-24 AK 4)", () => {
  it("restores the signed-in e-mail from GET /session", async () => {
    const session = useSession();
    signedIn("lena@example.org");

    const outcome = await session.load();

    expect(requestMock).toHaveBeenCalledWith("get", "/session");
    expect(outcome).toEqual({ ok: true });
    expect(session.email.value).toBe("lena@example.org");
  });

  it("stays signed out when the session has expired (401)", async () => {
    const session = useSession();
    answer(failure(401, "UNAUTHENTICATED"));

    await session.load();

    expect(session.email.value).toBeNull();
  });

  it("an expired session signs out a previously signed-in state", async () => {
    const session = useSession();
    signedIn("lena@example.org");
    await session.load();
    answer(failure(401, "UNAUTHENTICATED"));

    await session.load();

    expect(session.email.value).toBeNull();
  });
});

describe("logout (US-24 AK 3)", () => {
  async function signInAsLena() {
    const session = useSession();
    signedIn("lena@example.org");
    await session.login("lena@example.org", "secret123");
    return session;
  }

  it("calls DELETE /session and clears the signed-in state", async () => {
    const session = await signInAsLena();
    answer({ ok: true, data: undefined });

    const outcome = await session.logout();

    expect(requestMock).toHaveBeenLastCalledWith("delete", "/session");
    expect(outcome).toEqual({ ok: true });
    expect(session.email.value).toBeNull();
  });

  it("runs the registered cleanup so no pantry or recipe data stays on the device", async () => {
    const session = await signInAsLena();
    const cleanup = vi.fn();
    onSignOut(cleanup);
    answer({ ok: true, data: undefined });

    await session.logout();

    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("signs out locally even when the session was already expired (401)", async () => {
    const session = await signInAsLena();
    const cleanup = vi.fn();
    onSignOut(cleanup);
    answer(failure(401, "UNAUTHENTICATED"));

    await session.logout();

    expect(session.email.value).toBeNull();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("offline: the logout is not confirmed, so the state stays and the failure is reported", async () => {
    const session = await signInAsLena();
    const cleanup = vi.fn();
    onSignOut(cleanup);
    answer({ ok: false, kind: "offline" });

    const outcome = await session.logout();

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(session.email.value).toBe("lena@example.org");
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("a failed login does not run the cleanup", async () => {
    const session = useSession();
    const cleanup = vi.fn();
    onSignOut(cleanup);
    answer(failure(401, "LOGIN_FAILED"));

    await session.login("lena@example.org", "wrong");

    expect(cleanup).not.toHaveBeenCalled();
  });
});

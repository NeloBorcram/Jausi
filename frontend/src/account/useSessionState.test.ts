import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { resetSession, useSession } from "./useSession";

// Finding 1: signed in / signed out / unknown. Only "signedOut" may show login and register.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

function answer(result: ApiResult<unknown>): void {
  requestMock.mockResolvedValueOnce(result as never);
}

const signedIn = (email: string) => answer({ ok: true, data: { email } });
const offline: ApiResult<unknown> = { ok: false, kind: "offline" };
const status = (code: number, name: string): ApiResult<unknown> =>
  ({
    ok: false,
    kind: "error",
    status: code,
    error: { code: name, fields: [] },
  }) as ApiResult<unknown>;

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
});

describe("session state", () => {
  it("is unknown before anything was asked", () => {
    expect(useSession().state.value).toBe("unknown");
  });

  it("stays unknown while GET /session is pending", async () => {
    let finish: (value: never) => void = () => {};
    requestMock.mockReturnValueOnce(
      new Promise((resolve) => (finish = resolve)) as never,
    );
    const session = useSession();

    const pending = session.load();
    expect(session.state.value).toBe("unknown");

    finish({ ok: true, data: { email: "lena@example.org" } } as never);
    await pending;
    expect(session.state.value).toBe("signedIn");
  });

  it("is signedIn with the e-mail after a successful load", async () => {
    const session = useSession();
    signedIn("lena@example.org");
    await session.load();
    expect(session.state.value).toBe("signedIn");
    expect(session.email.value).toBe("lena@example.org");
  });

  it("is signedOut after a 401 on load", async () => {
    const session = useSession();
    answer(status(401, "UNAUTHENTICATED"));
    await session.load();
    expect(session.state.value).toBe("signedOut");
    expect(session.email.value).toBeNull();
  });

  it("becomes unknown (not signedOut) when GET /session is offline, and keeps the e-mail", async () => {
    const session = useSession();
    signedIn("lena@example.org");
    await session.load();
    answer(offline);

    await session.load();

    expect(session.state.value).toBe("unknown");
    expect(session.email.value).toBe("lena@example.org");
  });

  it("becomes unknown (not signedOut) on a server error of GET /session, and keeps the e-mail", async () => {
    const session = useSession();
    signedIn("lena@example.org");
    await session.load();
    answer(status(500, "UNKNOWN"));

    await session.load();

    expect(session.state.value).toBe("unknown");
    expect(session.email.value).toBe("lena@example.org");
  });

  it("recovers from unknown when the next load answers", async () => {
    const session = useSession();
    answer(offline);
    await session.load();
    signedIn("lena@example.org");
    await session.load();
    expect(session.state.value).toBe("signedIn");
  });

  it("login sets signedIn, logout sets signedOut", async () => {
    const session = useSession();
    signedIn("lena@example.org");
    await session.login("lena@example.org", "secret123");
    expect(session.state.value).toBe("signedIn");

    answer({ ok: true, data: undefined });
    await session.logout();
    expect(session.state.value).toBe("signedOut");
  });

  it("a failed login does not make the state signedOut when it was unknown", async () => {
    const session = useSession();
    answer(offline);
    await session.login("lena@example.org", "secret123");
    expect(session.state.value).toBe("unknown");
  });
});

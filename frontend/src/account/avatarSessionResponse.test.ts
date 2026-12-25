import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onUnauthenticated } from "../api/client";
import { clearSession, resetSession, useSession } from "./useSession";

const fetchMock = vi.fn<typeof fetch>();
const expired = () =>
  new Response(
    JSON.stringify({ error: { code: "UNAUTHENTICATED", fields: [] } }),
    { status: 401, headers: { "Content-Type": "application/json" } },
  );

async function login(email: string): Promise<void> {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ email, avatar: "broc" }), {
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(await useSession().login(email, "fixture-password")).toEqual({
    ok: true,
  });
}

beforeEach(() => {
  resetSession();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", { cookie: "" });
  onUnauthenticated(() => {});
});

afterEach(() => {
  onUnauthenticated(() => {});
  vi.unstubAllGlobals();
});

describe("real API avatar responses across session boundaries", () => {
  it.each(["ben@example.org", "anna@example.org"])(
    "does not sign out a new session for %s on an earlier save's 401",
    async (nextEmail) => {
      await login("anna@example.org");
      const signedOut = vi.fn(() => clearSession());
      onUnauthenticated(signedOut);
      let finish!: (response: Response) => void;
      fetchMock.mockReturnValueOnce(
        new Promise((resolve) => (finish = resolve)),
      );
      const session = useSession();
      const pending = session.setAvatar("peri");
      await login(nextEmail);

      finish(expired());
      expect((await pending).ok).toBe(false);

      expect(signedOut).not.toHaveBeenCalled();
      expect(session.state.value).toBe("signedIn");
      expect(session.email.value).toBe(nextEmail);
      expect(session.avatar.value).toBe("broc");
    },
  );

  it("still signs out the current session on a current save's 401", async () => {
    await login("anna@example.org");
    const signedOut = vi.fn(() => clearSession());
    onUnauthenticated(signedOut);
    fetchMock.mockResolvedValueOnce(expired());

    expect((await useSession().setAvatar("peri")).ok).toBe(false);

    expect(signedOut).toHaveBeenCalledOnce();
    expect(useSession().state.value).toBe("signedOut");
    expect(useSession().email.value).toBeNull();
    expect(useSession().avatar.value).toBeNull();
  });

  it("does not retry an earlier save with the new session's CSRF token", async () => {
    await login("anna@example.org");
    let finish!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const pending = useSession().setAvatar("peri");
    await login("ben@example.org");
    document.cookie = "XSRF-TOKEN=new-session-token";
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ avatar: "peri" }), {
        headers: { "Content-Type": "application/json" },
      }),
    );

    finish(
      new Response(
        JSON.stringify({ error: { code: "FORBIDDEN", fields: [] } }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    expect((await pending).ok).toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(useSession().email.value).toBe("ben@example.org");
    expect(useSession().avatar.value).toBe("broc");
  });

  it.each([401, 403])(
    "ignores old authentication effects while a new login body is pending (%s)",
    async (status) => {
      await login("anna@example.org");
      const signedOut = vi.fn(() => clearSession());
      onUnauthenticated(signedOut);
      let finishAvatar!: (response: Response) => void;
      fetchMock.mockReturnValueOnce(
        new Promise((resolve) => (finishAvatar = resolve)),
      );
      const session = useSession();
      const avatarSave = session.setAvatar("peri");
      let finishBody!: (body: unknown) => void;
      const loginResponse = new Response(null, {
        headers: { "Content-Type": "application/json" },
      });
      const readBody = vi
        .spyOn(loginResponse, "json")
        .mockReturnValueOnce(new Promise((resolve) => (finishBody = resolve)));
      fetchMock.mockResolvedValueOnce(loginResponse);
      const nextLogin = session.login("ben@example.org", "fixture-password");
      await vi.waitFor(() => expect(readBody).toHaveBeenCalledOnce());
      document.cookie = "XSRF-TOKEN=new-session-token";
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ avatar: "peri" }), {
          headers: { "Content-Type": "application/json" },
        }),
      );

      finishAvatar(
        new Response(
          JSON.stringify({
            error: {
              code: status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
              fields: [],
            },
          }),
          { status, headers: { "Content-Type": "application/json" } },
        ),
      );
      await avatarSave;
      finishBody({ email: "ben@example.org", avatar: "broc" });
      await nextLogin;

      expect(signedOut).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(session.email.value).toBe("ben@example.org");
      expect(session.avatar.value).toBe("broc");
    },
  );
});

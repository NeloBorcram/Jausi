import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, type ApiResult } from "../api/client";
import { FIGURES, figureSrc } from "./avatars";
import spec from "../../../api/openapi.yaml?raw";
import de from "../i18n/locales/de.json";
import en from "../i18n/locales/en.json";
import {
  clearSession,
  expireKeepingPage,
  resetSession,
  setKnownEmailStore,
  useSession,
} from "./useSession";

// #174: the avatar shows at once, is kept on the device and is taken back when saving fails.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);
const ANNA = "anna@example.org";

function answer(result: ApiResult<unknown>): void {
  requestMock.mockResolvedValueOnce(result as never);
}

async function signedIn(avatar: string | null = null): Promise<void> {
  answer({ ok: true, data: { email: ANNA, avatar } });
  await useSession().login(ANNA, "secret123");
  requestMock.mockClear();
}

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
  setKnownEmailStore(null);
});

describe("setAvatar", () => {
  it("sends the choice, keeps what the server answers and remembers it on the device", async () => {
    const written = vi.fn();
    setKnownEmailStore({
      read: () => null,
      write: () => {},
      writeAvatar: written,
    });
    await signedIn();
    answer({ ok: true, data: { avatar: "kaesi" } });

    const outcome = await useSession().setAvatar("kaesi");

    expect(outcome).toEqual({ ok: true });
    expect(requestMock).toHaveBeenCalledExactlyOnceWith(
      "put",
      "/account/avatar",
      { body: { avatar: "kaesi" } },
    );
    expect(useSession().avatar.value).toBe("kaesi");
    expect(written).toHaveBeenLastCalledWith("kaesi");
  });

  it("shows the choice before the server has answered", async () => {
    await signedIn("apfi");
    let finish!: (value: never) => void;
    requestMock.mockReturnValueOnce(
      new Promise((resolve) => (finish = resolve)) as never,
    );

    const pending = useSession().setAvatar("peri");

    expect(useSession().avatar.value).toBe("peri");
    finish({ ok: true, data: { avatar: "peri" } } as never);
    await pending;
  });

  it("takes the choice back when the server refuses it", async () => {
    await signedIn("apfi");
    answer({
      ok: false,
      kind: "error",
      status: 500,
      error: { code: "UNKNOWN", fields: [] },
    });

    const outcome = await useSession().setAvatar("peri");

    expect(outcome.ok).toBe(false);
    expect(useSession().avatar.value).toBe("apfi");
  });

  it("takes the choice back offline and reports it as offline", async () => {
    await signedIn(null);
    answer({ ok: false, kind: "offline" });

    const outcome = await useSession().setAvatar("semmi");

    expect(outcome).toEqual({ ok: false, kind: "offline" });
    expect(useSession().avatar.value).toBeNull();
  });

  for (const boundary of [
    "another account signs in",
    "the same address signs in again",
    "the account signs out",
    "the session expires",
  ] as const) {
    it.each([
      ["success", { ok: true, data: { avatar: "peri" } }],
      [
        "server failure",
        {
          ok: false,
          kind: "error",
          status: 500,
          error: { code: "UNKNOWN", fields: [] },
        },
      ],
      ["offline failure", { ok: false, kind: "offline" }],
    ] as const)(`ignores a late %s after ${boundary}`, async (_, response) => {
      const written = vi.fn();
      setKnownEmailStore({
        read: () => null,
        write: () => {},
        writeAvatar: written,
      });
      await signedIn("apfi");
      let finish!: (value: never) => void;
      requestMock.mockReturnValueOnce(
        new Promise((resolve) => (finish = resolve)) as never,
      );
      const session = useSession();
      const pending = session.setAvatar("peri");
      expect(session.avatar.value).toBe("peri");

      if (boundary === "another account signs in") {
        answer({
          ok: true,
          data: { email: "ben@example.org", avatar: "broc" },
        });
        await session.login("ben@example.org", "secret123");
      } else if (boundary === "the same address signs in again") {
        answer({ ok: true, data: { email: ANNA, avatar: "kaesi" } });
        await session.login(ANNA, "secret123");
      } else if (boundary === "the account signs out") {
        clearSession();
      } else {
        expireKeepingPage();
      }
      const current = {
        email: session.email.value,
        avatar: session.avatar.value,
        state: session.state.value,
      };
      written.mockClear();

      finish(response as never);
      const outcome = await pending;
      expect({
        email: session.email.value,
        avatar: session.avatar.value,
        state: session.state.value,
      }).toEqual(current);
      expect(written).not.toHaveBeenCalled();
      expect(outcome).toEqual({
        ok: false,
        kind: "error",
        code: "UNAUTHENTICATED",
        fields: {},
      });
    });
  }
});

describe("the avatar of the session", () => {
  it("comes with the login and is gone after signing out", async () => {
    await signedIn("broc");
    expect(useSession().avatar.value).toBe("broc");

    answer({ ok: true, data: undefined });
    await useSession().logout();

    expect(useSession().avatar.value).toBeNull();
  });

  it("is the last known one while the session is not yet confirmed", async () => {
    setKnownEmailStore({
      read: () => ANNA,
      write: () => {},
      readAvatar: () => "beeri",
    });
    answer({ ok: false, kind: "offline" });

    await useSession().load();

    expect(useSession().email.value).toBe(ANNA);
    expect(useSession().avatar.value).toBe("beeri");
  });
});

describe("figures", () => {
  it("match the avatar enum of the API and have names in both languages", () => {
    const enumLine = /Avatar:[^\n]*\n[^\n]*\n\s*enum: \[([^\]]*)\]/.exec(spec)!;
    const codes = enumLine[1]!
      .split(",")
      .map((code) => code.trim())
      .filter((code) => code !== "null");
    expect(FIGURES.map((f) => f.code).sort()).toEqual([...codes].sort());
    for (const f of FIGURES) {
      for (const messages of [de, en]) {
        expect(messages.avatar.figures).toHaveProperty(f.code);
      }
    }
  });

  it("are nine with distinct codes and pictures", () => {
    expect(FIGURES).toHaveLength(9);
    expect(new Set(FIGURES.map((f) => f.code)).size).toBe(9);
    expect(new Set(FIGURES.map((f) => f.src)).size).toBe(9);
  });

  it("have a picture by code and none for the initial or an unknown code", () => {
    for (const f of FIGURES) expect(figureSrc(f.code)).toBe(f.src);
    expect(figureSrc(null)).toBeUndefined();
    expect(figureSrc("gibt-es-nicht")).toBeUndefined();
  });
});

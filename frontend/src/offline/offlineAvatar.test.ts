import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  confirmAccount,
  resetSession,
  useSession,
} from "../account/useSession";
import {
  registerOfflineCleanup,
  saveRecipes,
  setOfflineStorage,
} from "./offlineCache";
import { memoryStorage } from "./testStorage";

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn().mockResolvedValue({ ok: false, kind: "offline" }),
}));

// #174: after an offline reload the header still shows the avatar, but only of the owner.

const NOW = new Date("2026-12-11T09:00:00Z");
const ANNA = "anna@example.org";

let device: ReturnType<typeof memoryStorage>;
let tab: ReturnType<typeof memoryStorage>;

function offlineReload(): void {
  resetSession();
  registerOfflineCleanup();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  device = memoryStorage();
  tab = memoryStorage();
  setOfflineStorage(device);
  vi.stubGlobal("sessionStorage", tab);
  offlineReload();
});

describe("avatar on the device", () => {
  it("is kept in the tab when the account is confirmed and read back after a reload", async () => {
    confirmAccount(ANNA, "kaesi", "41");
    expect(JSON.parse(tab.data.get("jausi.session.v2.avatar")!)).toEqual({
      owner: ANNA,
      accountId: "41",
      avatar: "kaesi",
    });

    offlineReload();
    tab.data.set(
      "jausi.session.v2.identity",
      JSON.stringify({ email: ANNA, accountId: "41" }),
    );
    tab.data.set(
      "jausi.session.v2.avatar",
      JSON.stringify({ owner: ANNA, accountId: "41", avatar: "peri" }),
    );
    await useSession()
      .load()
      .catch(() => undefined);

    expect(useSession().avatar.value).toBe("peri");
  });

  it("is read from the copy of the data when the tab has none", async () => {
    useSession().email.value = ANNA;
    useSession().accountId.value = "41";
    useSession().avatar.value = "semmi";
    saveRecipes([], NOW);

    offlineReload();
    await useSession()
      .load()
      .catch(() => undefined);

    expect(useSession().email.value).toBe(ANNA);
    expect(useSession().avatar.value).toBe("semmi");
  });

  it("belongs to its owner: another account sees the initial", async () => {
    tab.data.set(
      "jausi.session.v2.avatar",
      JSON.stringify({
        owner: "ben@example.org",
        accountId: "42",
        avatar: "peri",
      }),
    );
    tab.data.set(
      "jausi.session.v2.identity",
      JSON.stringify({ email: ANNA, accountId: "41" }),
    );

    await useSession()
      .load()
      .catch(() => undefined);

    expect(useSession().avatar.value).toBeNull();
  });

  it("an unreadable copy shows the initial instead of failing", async () => {
    tab.data.set(
      "jausi.session.v2.identity",
      JSON.stringify({ email: ANNA, accountId: "41" }),
    );
    tab.data.set("jausi.session.v2.avatar", "{kaputt");

    await useSession()
      .load()
      .catch(() => undefined);

    expect(useSession().email.value).toBe(ANNA);
    expect(useSession().avatar.value).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { get as httpGet } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";

const frontend = new URL("../", import.meta.url);
const lock = JSON.parse(readFileSync(new URL("package-lock.json", frontend)));

async function get(url, options) {
  return fetch(url, { signal: AbortSignal.timeout(1000), ...options });
}

async function ready() {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await get("http://127.0.0.1:5173/api/session");
      if (response.ok) return response.json();
    } catch {
      // Vite or the local mock has not started yet.
    }
    await delay(100);
  }
  throw new Error("Mock frontend did not become ready");
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
  }
  for (const port of [4010, 5173]) {
    await expect(get(`http://127.0.0.1:${port}/`)).rejects.toThrow();
  }
}

describe("local development mock", () => {
  it("removes the vulnerable Prism/postman dependency graph", () => {
    expect(lock.packages[""].devDependencies).not.toHaveProperty(
      "@stoplight/prism-cli",
    );
    expect(
      Object.keys(lock.packages).some((name) =>
        /\/(@stoplight\/prism-[^/]+|postman-collection)$/.test(name),
      ),
    ).toBe(false);
  });

  it("starts, proxies synthetic contract responses, blocks admin and stops both processes", async () => {
    const child = spawn(process.execPath, ["scripts/dev-mock.mjs"], {
      cwd: frontend,
      stdio: "ignore",
    });
    try {
      const account = await ready();
      expect(account.email).toMatch(/\.invalid$/);
      expect(account).toHaveProperty("avatar");
      expect(
        await (await get("http://127.0.0.1:5173/api/session")).json(),
      ).toEqual(account);
      expect(
        await (await get("http://127.0.0.1:5173/api/auth/options")).json(),
      ).toEqual({ enabled: false, canMigrate: false, linked: false });
      expect(
        (await get("http://127.0.0.1:5173/oauth2/authorization/keycloak"))
          .status,
      ).toBe(404);
      expect(
        await new Promise((resolve, reject) => {
          httpGet(
            "http://127.0.0.1:4010/session",
            { headers: { Host: "external.invalid" } },
            (response) => {
              response.resume();
              resolve(response.statusCode);
            },
          ).on("error", reject);
        }),
      ).toBe(403);
      const ingredients = await get(
        "http://127.0.0.1:5173/api/ingredients?q=mock",
      );
      expect(ingredients.status).toBe(200);
      expect(await ingredients.json()).toBeInstanceOf(Array);
      expect(
        (await get("http://127.0.0.1:5173/api/admin/users?q=mock")).status,
      ).toBe(403);
      expect(
        (
          await get("http://127.0.0.1:5173/api/auth/backchannel-logout", {
            method: "POST",
          })
        ).status,
      ).toBe(403);
      expect(
        (await get("http://127.0.0.1:5173/api/not-a-contract-route")).status,
      ).toBe(404);
      expect(
        (await get("http://127.0.0.1:5173/api/pantry/2", { method: "DELETE" }))
          .status,
      ).toBe(204);
    } finally {
      await stop(child);
    }
  }, 20_000);

  it("preserves the separate read-only admin scenario", async () => {
    const child = spawn(process.execPath, ["scripts/dev-mock.mjs", "--admin"], {
      cwd: frontend,
      stdio: "ignore",
    });
    try {
      expect((await ready()).email).toMatch(/\.invalid$/);
      const permission = await get(
        "http://127.0.0.1:5173/api/auth/permissions",
      );
      expect((await permission.json()).roles).toContain("ADMIN");
      expect(
        (await get("http://127.0.0.1:5173/api/admin/users?q=example")).status,
      ).toBe(200);
      expect(
        (await get("http://127.0.0.1:5173/api/account", { method: "DELETE" }))
          .status,
      ).toBe(403);
    } finally {
      await stop(child);
    }
  }, 20_000);
});

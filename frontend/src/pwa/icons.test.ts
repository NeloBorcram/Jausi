import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { manifest } from "./manifest";

const root = resolve(__dirname, "../..");
const html = readFileSync(resolve(root, "index.html"), "utf8");

describe("favicon and app icons", () => {
  it("ships all icon files", () => {
    for (const file of [
      "favicon.svg",
      "apple-touch-icon.png",
      "icon-192.png",
      "icon-512.png",
      "icon-maskable-512.png",
    ]) {
      expect(existsSync(resolve(root, "public", file)), file).toBe(true);
    }
  });

  it("links favicon and apple-touch-icon in index.html", () => {
    expect(html).toMatch(/<link[^>]+rel="icon"[^>]+href="\/favicon\.svg"/);
    expect(html).toMatch(
      /<link[^>]+rel="apple-touch-icon"[^>]+href="\/apple-touch-icon\.png"/,
    );
  });

  it("lists 192, 512 and maskable icons in the manifest", () => {
    const icons = manifest.icons ?? [];
    const has = (sizes: string, purpose: string) =>
      icons.some((i) => i.sizes === sizes && (i.purpose ?? "any") === purpose);
    expect(has("192x192", "any")).toBe(true);
    expect(has("512x512", "any")).toBe(true);
    expect(has("512x512", "maskable")).toBe(true);
    for (const i of icons) {
      expect(
        existsSync(resolve(root, "public", i.src.replace(/^\//, ""))),
      ).toBe(true);
    }
  });
});

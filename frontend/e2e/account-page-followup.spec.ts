import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { register } from "./helpers";

// Follow-up to the account page redesign (PR 262): long address wrap, keyboard order and focus return.

test("75-character address at 320 px breaks after @ or before dots, never inside the domain ending", async ({
  page,
}) => {
  const id = randomUUID();
  const addr = `${"a".repeat(75 - "@example.org".length - id.length - 1)}-${id}@example.org`;
  await register(page, addr);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/account");
  const mail = page.getByRole("main").getByText(addr, { exact: true });
  await expect(mail).toBeVisible();
  await expect(mail).toHaveText(addr);
  // Every line of the address, as the characters' vertical positions show.
  const lines = await mail.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rows: { ch: string; y: number }[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n as Text;
      for (let i = 0; i < t.length; i++) {
        const r = document.createRange();
        r.setStart(t, i);
        r.setEnd(t, i + 1);
        const b = r.getClientRects()[0];
        if (b) rows.push({ ch: t.data[i]!, y: Math.round(b.top) });
      }
    }
    return rows;
  });
  const all = lines.map((l) => l.ch).join("");
  expect(all).toBe(addr);
  const tail = lines.slice(lines.length - "example.org".length);
  expect(
    new Set(tail.map((l) => l.y)).size,
    "example.org stays on one line",
  ).toBe(1);
  const sw = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  expect(sw.sw).toBeLessThanOrEqual(sw.iw);
});

test("tab order through the rows and focus returns to the button that opened the steps after cancelling", async ({
  page,
}) => {
  await register(page, `e2e-${randomUUID()}@example.org`);
  await page.goto("/account");
  const main = page.getByRole("main");
  const names = [
    "Avatar ändern",
    "Abmelden",
    "Datenschutz",
    "Impressum",
    "Konto löschen …",
  ];
  await main.getByRole("button", { name: names[0]!, exact: true }).focus();
  for (const name of names) {
    await expect(
      main
        .locator("a, button")
        .filter({ hasText: new RegExp(`^\\s*${name}`) })
        .last(),
      name,
    ).toBeFocused();
    await page.keyboard.press("Tab");
  }
  const trigger = main.getByRole("button", {
    name: "Konto löschen …",
    exact: true,
  });
  // Cancel at the password step (Escape, then the button): the focus returns to the button
  // that opened the steps (#100), which stays inside the danger zone.
  const start = page.getByRole("button", {
    name: "Konto endgültig löschen",
    exact: true,
  });
  await trigger.click();
  await start.click();
  await expect(page.locator("input[type=password]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await start.click();
  await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
  await expect(start).toBeFocused();
});

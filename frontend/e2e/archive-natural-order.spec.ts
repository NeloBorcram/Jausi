import { expect, test, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./helpers";

// Issue #210: the archive lists numbers in recipe names by value ("Rezept 2" before "Rezept 10")
// and umlauts next to their base letter, in German and English.

const NAMES = [
  "Rezept 10",
  "Rezept 2",
  "Rezept 1",
  "Äpfelstrudel",
  "Zwetschkenknödel",
  "Apfelmus",
];
const EXPECTED = [
  "Apfelmus",
  "Äpfelstrudel",
  "Rezept 1",
  "Rezept 2",
  "Rezept 10",
  "Zwetschkenknödel",
];

async function xsrf(page: Page): Promise<Record<string, string>> {
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "XSRF-TOKEN",
  );
  return cookie ? { "X-XSRF-TOKEN": decodeURIComponent(cookie.value) } : {};
}

async function prepare(page: Page): Promise<void> {
  await register(page, uniqueEmail());
  const search = await page.request.get(
    `/api/ingredients?search=${encodeURIComponent("Reis")}`,
  );
  expect(search.ok()).toBe(true);
  const reis = ((await search.json()) as { id: number; name: string }[]).find(
    (i) => i.name === "Reis",
  );
  expect(reis, "ingredient Reis in catalog").toBeDefined();
  for (const name of NAMES) {
    const post = await page.request.post("/api/recipes", {
      headers: await xsrf(page),
      data: {
        name,
        ingredients: [{ ingredientId: reis!.id }],
        instructions: "Kochen.",
      },
    });
    expect(post.ok(), `POST /recipes ${name}`).toBe(true);
  }
}

for (const locale of ["de", "en"] as const) {
  test(`archive sorts recipe names naturally (${locale})`, async ({ page }) => {
    await prepare(page);
    await page.evaluate((l) => localStorage.setItem("jausi.locale", l), locale);
    await page.goto("/recipes");
    const links = page.locator(".card .card-link");
    await expect(links).toHaveCount(NAMES.length);
    await expect(links).toHaveText(EXPECTED);
  });
}

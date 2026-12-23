import { beforeEach, describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";
import { clearSession } from "../account/useSession";
import { useKeptFilter } from "./useKeptFilter";

// #99: the archive filter is still set after looking at a recipe, but never for another account.

/** Opens the archive: a new page instance with its own filter. */
function openArchive() {
  const filter = ref(false);
  useKeptFilter(filter);
  return filter;
}

describe("kept archive filter", () => {
  beforeEach(() => clearSession());

  it("is still set when the archive is opened again", async () => {
    openArchive().value = true;
    await nextTick();
    expect(openArchive().value).toBe(true);
  });

  it("is reset on sign-out, so the next account starts without it", async () => {
    openArchive().value = true;
    await nextTick();
    clearSession();
    expect(openArchive().value).toBe(false);
  });
});

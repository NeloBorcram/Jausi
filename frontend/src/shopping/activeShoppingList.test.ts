import { afterEach, describe, expect, it } from "vitest";
import { confirmAccount, resetSession } from "../account/useSession";
import {
  defaultShoppingListName,
  preferredShoppingList,
  rememberShoppingList,
  startShoppingTransfer,
} from "./activeShoppingList";

const lists = [
  { id: 8, name: "Shopping list 1" },
  { id: 5, name: "Shopping list 3" },
  { id: 4, name: "Weekend" },
];

afterEach(resetSession);

describe("automatic shopping lists", () => {
  it("numbers without asking for a name, ignoring custom names", () => {
    expect(defaultShoppingListName("Shopping list", [])).toBe(
      "Shopping list 1",
    );
    expect(defaultShoppingListName("Shopping list", lists)).toBe(
      "Shopping list 4",
    );
    expect(defaultShoppingListName("Einkaufsliste", lists)).toBe(
      "Einkaufsliste 1",
    );
  });

  it("keeps a selected list on recipe/page navigation but checks current membership", () => {
    confirmAccount("one@example.invalid", null, "42");
    expect(preferredShoppingList(lists)).toBe(8);
    rememberShoppingList(5);
    expect(preferredShoppingList(lists)).toBe(5);
    expect(preferredShoppingList(lists.filter((list) => list.id !== 5))).toBe(
      8,
    );
    resetSession();
    confirmAccount("two@example.invalid", null, "43");
    expect(preferredShoppingList(lists)).toBe(8);
  });

  it("blocks simultaneous auto-creations and releases only the original session's lease", () => {
    confirmAccount("one@example.invalid", null, "42");
    const release = startShoppingTransfer();
    expect(release).not.toBeNull();
    expect(startShoppingTransfer()).toBeNull();
    resetSession();
    confirmAccount("two@example.invalid", null, "43");
    const next = startShoppingTransfer();
    expect(next).not.toBeNull();
    release?.();
    expect(startShoppingTransfer()).toBeNull();
    next?.();
    const last = startShoppingTransfer();
    expect(last).not.toBeNull();
    last?.();
  });
});

import { ref, watch } from "vue";
import { shoppingCategories, type ShoppingCategory } from "./types";

export type ShoppingOrder = "added" | "alphabetical" | "category";
export type BoughtPlacement = "category" | "end" | "collapsed";
type Row = {
  id: number;
  name: string;
  category: ShoppingCategory;
  checked: boolean;
};
type Group<T> = {
  key: string;
  category: ShoppingCategory | null;
  bought: boolean;
  collapsed: boolean;
  items: T[];
};

export function displayGroups<T extends Row>(
  rows: readonly T[],
  order: ShoppingOrder,
  placement: BoughtPlacement,
  locale: string,
): Group<T>[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const sort = (items: T[]) =>
    items.sort((a, b) =>
      order === "alphabetical"
        ? collator.compare(a.name, b.name) || a.id - b.id
        : a.id - b.id,
    );
  const inline = order === "category" && placement === "category";
  const open = rows.filter((row) => !row.checked);
  const bought = rows.filter((row) => row.checked);
  const groups: Group<T>[] = [];
  if (order === "category") {
    for (const category of shoppingCategories) {
      const items = sort(open.filter((row) => row.category === category));
      if (inline)
        items.push(...sort(bought.filter((row) => row.category === category)));
      if (items.length)
        groups.push({
          key: category,
          category,
          bought: false,
          collapsed: false,
          items,
        });
    }
  } else if (open.length) {
    groups.push({
      key: "open",
      category: null,
      bought: false,
      collapsed: false,
      items: sort(open),
    });
  }
  if (!inline && bought.length)
    groups.push({
      key: "bought",
      category: null,
      bought: true,
      collapsed: placement === "collapsed",
      items: sort(bought),
    });
  return groups;
}

/** Only presentation choices, never private lists or guest capabilities. */
export function useShoppingDisplay(view: "account" | "guest") {
  const key = "jausi.shopping.display." + view;
  const order = ref<ShoppingOrder>("category");
  const placement = ref<BoughtPlacement>(
    view === "account" ? "collapsed" : "end",
  );
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (["added", "alphabetical", "category"].includes(saved?.order))
      order.value = saved.order;
    if (["category", "end", "collapsed"].includes(saved?.placement))
      placement.value = saved.placement;
  } catch {
    /* Storage is optional. */
  }
  watch([order, placement], () => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ order: order.value, placement: placement.value }),
      );
    } catch {
      /* Keep the current in-memory choices. */
    }
  });
  return { order, placement };
}

<script lang="ts">
import { defineComponent, h } from "vue";

// Render function instead of a template: the server renderer keeps the
// camelCase viewBox only for vnode-rendered svg elements.
export type IconName =
  | "basket"
  | "shopping-cart"
  | "share"
  | "book"
  | "user"
  | "smile"
  | "shield"
  | "file-text"
  | "log-out"
  | "trash"
  | "pencil"
  | "plus"
  | "search"
  | "chevron-left"
  | "chevron-right"
  | "chevron-down"
  | "fork"
  | "check"
  | "globe"
  | "x"
  | "ellipsis"
  | "users";

const ICONS: Record<IconName, string[]> = {
  x: ["M6 6l12 12", "M18 6L6 18"],
  ellipsis: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  users: [
    "M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M3 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2",
    "M16 4a4 4 0 0 1 0 7",
    "M18 14a5 5 0 0 1 3 5v2",
  ],
  "shopping-cart": [
    "M3 4h3l3 11h10l2-8H7",
    "M11 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2",
    "M18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2",
  ],
  share: ["M12 15V3m-5 5 5-5 5 5M5 12v8h14v-8"],
  basket: ["M3 9h18l-2 11H5z", "M8 9l3-5", "M16 9l-3-5"],
  book: [
    "M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z",
    "M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3",
    "M9 8h6",
  ],
  user: [
    "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1",
  ],
  smile: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
    "M8 14s1.5 2 4 2 4-2 4-2",
    "M9 9h.01",
    "M15 9h.01",
  ],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  "file-text": [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "M16 13H8",
    "M16 17H8",
    "M10 9H8",
  ],
  "log-out": [
    "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",
    "M16 17l5-5-5-5",
    "M21 12H9",
  ],
  trash: ["M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"],
  pencil: ["M4 20l1-4L16 5l3 3L8 19z", "M14 7l3 3"],
  plus: ["M12 5v14", "M5 12h14"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M21 21l-4.5-4.5"],
  "chevron-left": ["M15 5l-7 7 7 7"],
  "chevron-right": ["M9 5l7 7-7 7"],
  "chevron-down": ["M5 9l7 7 7-7"],
  // Fork and knife (drawn after Lucide "utensils", https://lucide.dev, ISC).
  fork: [
    "M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2",
    "M7 2v20",
    "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7",
  ],
  check: ["M5 12.5l4.5 4.5L19 7"],
  globe: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
    "M2 12h20",
    "M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z",
  ],
};

export default defineComponent({
  name: "AppIcon",
  props: {
    name: { type: String as () => IconName, required: true },
    size: { type: Number, default: 24 },
    strokeWidth: { type: Number, default: 2 },
  },
  setup(props) {
    return () => {
      const shapes = ICONS[props.name];
      if (!shapes) return null;
      return h(
        "svg",
        {
          viewBox: "0 0 24 24",
          width: props.size,
          height: props.size,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": props.strokeWidth,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        shapes.map((d) => h("path", { key: d, d })),
      );
    };
  },
});
</script>

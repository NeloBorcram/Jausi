/**
 * Line icons of the legal pages (24x24 grid, stroke 2, drawn by hand in the style of
 * Lucide, https://lucide.dev, ISC licence; no code taken from there). Each icon is a list
 * of SVG path data.
 */
const circle = (cx: number, cy: number, r: number): string =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const shield = "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z";

export const icons = {
  lock: [
    "M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z",
    "M8 11V8a4 4 0 0 1 8 0v3",
  ],
  check: ["M5 12l5 5 9-10"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  info: [circle(12, 12, 9), "M12 11v6", "M12 7v.01"],
  person: [circle(12, 8, 4), "M4 21c1-6 15-6 16 0"],
  database: [
    "M4 6a8 3 0 0 0 16 0a8 3 0 0 0-16 0",
    "M4 6v12c0 2 16 2 16 0V6",
    "M4 12c0 2 16 2 16 0",
  ],
  document: ["M6 3h9l4 4v14H6z", "M14 3v5h5", "M9 13h6", "M9 17h6"],
  cookie: [circle(12, 12, 9), "M9 10v.01", "M14 15v.01", "M15 9v.01"],
  browser: ["M3 5h18v14H3z", "M3 9h18"],
  pin: ["M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z", "M12 10v.01"],
  shield: [shield],
  clock: [circle(12, 12, 9), "M12 7v5l3 2"],
  shieldCheck: [shield, "M9 12l2 2 4-4"],
  mail: ["M3 6h18v12H3z", "M3 7l9 7 9-7"],
  building: [
    "M5 21V4h9v17",
    "M14 9h5v12",
    "M3 21h18",
    "M8 8h2",
    "M8 12h2",
    "M8 16h2",
  ],
  flag: ["M5 21V4", "M5 4h12l-2 4 2 4H5"],
  userCheck: [circle(9, 8, 4), "M2 21c1-6 13-6 14 0", "M16 12l2 2 4-4"],
  scale: ["M12 4v16", "M7 20h10", "M5 7h14", "M5 7l-3 7h6z", "M19 7l-3 7h6z"],
} satisfies Record<string, string[]>;

export type IconName = keyof typeof icons;

/** Icons of the sections, in the order of the Markdown headings (same in every language). */
export const sectionIcons: Record<"privacy" | "imprint", IconName[]> = {
  privacy: [
    "person",
    "database",
    "document",
    "cookie",
    "browser",
    "pin",
    "shield",
    "clock",
    "shieldCheck",
    "mail",
    "browser",
  ],
  imprint: ["building", "flag", "userCheck", "scale", "shield"],
};

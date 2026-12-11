import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { i18n } from "../i18n";
import UpdateBanner from "./UpdateBanner.vue";
import { applyUpdate, dismiss, needRefresh } from "./updatePrompt";

// The notice "Neue Version verfügbar" with "Neu laden" and a close button.

vi.mock("./updatePrompt", async () => {
  const { ref } = await import("vue");
  return { needRefresh: ref(false), applyUpdate: vi.fn(), dismiss: vi.fn() };
});

async function html(locale: "de" | "en" = "de"): Promise<string> {
  i18n.global.locale.value = locale;
  return renderToString(
    createSSRApp({ render: () => h(UpdateBanner) }).use(i18n),
  );
}

/** Minimal element tree (Node environment, no DOM) to click rendered buttons. */
interface El {
  tag: string;
  props: Record<string, unknown>;
  children: El[];
  text: string;
}
const el = (tag: string): El => ({ tag, props: {}, children: [], text: "" });
const { createApp } = createRenderer<El, El>({
  createElement: el,
  createText: (text) => ({ ...el("#text"), text }),
  createComment: () => el("#comment"),
  setText: (node, text) => void (node.text = text),
  setElementText: (node, text) => {
    node.children = [];
    node.text = text;
  },
  insert: (child, parent, anchor) => {
    const i = anchor ? parent.children.indexOf(anchor) : -1;
    if (i < 0) parent.children.push(child);
    else parent.children.splice(i, 0, child);
  },
  remove: (child) => void child,
  parentNode: () => null,
  nextSibling: () => null,
  patchProp: (node, key, _prev, next) => void (node.props[key] = next),
});
const all = (node: El): El[] => [node, ...node.children.flatMap(all)];
const textOf = (node: El): string =>
  node.text + node.children.map(textOf).join("");

function mountBanner(): El[] {
  i18n.global.locale.value = "de";
  const root = el("root");
  createApp({ render: () => h(UpdateBanner) })
    .use(i18n)
    .mount(root);
  return all(root).filter((n) => n.tag === "button");
}

describe("UpdateBanner", () => {
  beforeEach(() => {
    needRefresh.value = false;
    vi.mocked(applyUpdate).mockClear();
    vi.mocked(dismiss).mockClear();
  });

  it("renders nothing while no new version is waiting", async () => {
    const out = await html();
    expect(out).not.toContain("Neue Version");
    expect(out).not.toMatch(/<button/);
  });

  it("announces the new version as a status message in German", async () => {
    needRefresh.value = true;
    const out = await html("de");
    expect(out).toMatch(/role="status"/);
    expect(out).toContain("Neue Version verfügbar");
    expect(out).toMatch(/<button[^>]*type="button"[^>]*>\s*Neu laden\s*<\/button>/);
  });

  it("has a close button with an accessible name", async () => {
    needRefresh.value = true;
    expect(await html("de")).toMatch(
      /<button[^>]*aria-label="Hinweis schließen"/,
    );
  });

  it("uses the English texts", async () => {
    needRefresh.value = true;
    const out = await html("en");
    expect(out).toContain("New version available");
    expect(out).toMatch(/>\s*Reload\s*</);
    expect(out).toMatch(/aria-label="Close notice"/);
  });

  it("reload calls applyUpdate, close calls dismiss", async () => {
    needRefresh.value = true;
    await nextTick();
    const buttons = mountBanner();
    const reload = buttons.find((b) => textOf(b).trim() === "Neu laden");
    const close = buttons.find(
      (b) => b.props["aria-label"] === "Hinweis schließen",
    );
    expect(reload).toBeDefined();
    expect(close).toBeDefined();
    (close!.props.onClick as () => void)();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(applyUpdate).not.toHaveBeenCalled();
    (reload!.props.onClick as () => void)();
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });
});

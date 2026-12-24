import { describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { i18n } from "../../i18n";
import QuickPantryPicker from "./QuickPantryPicker.vue";

describe("quick picker dialog before its catalog loads", () => {
  it.each(["de", "en"] as const)(
    "renders a named dialog with no enabled save before loading (%s)",
    async (locale) => {
      i18n.global.locale.value = locale;
      const save = vi.fn(async () => true);
      const html = await renderToString(
        createSSRApp(QuickPantryPicker, {
          pantry: [],
          blocked: true,
          canWrite: () => false,
          save,
        }).use(i18n),
      );
      const { t } = i18n.global;
      const headingId = html.match(/<h2 id="([^"]+)"/)?.[1];
      expect(headingId).toBeTruthy();
      expect(html).toContain(`aria-labelledby="${headingId}"`);
      expect(html).toContain(t("quickPantry.title"));
      expect(html).toContain(t("quickPantry.unavailable"));
      expect(html).toContain(t("quickPantry.search"));
      const confirm = [...html.matchAll(/<button[^>]*>[^<]*<\/button>/g)]
        .map((match) => match[0])
        .find((button) => button.includes(t("quickPantry.confirm")));
      expect(confirm).toContain("disabled");
      expect(html).not.toContain('type="checkbox"');
      expect(save).not.toHaveBeenCalled();
      i18n.global.locale.value = "de";
    },
  );
});

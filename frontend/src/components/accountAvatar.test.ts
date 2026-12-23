import { describe, expect, it } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { figureSrc } from "../account/avatars";
import AccountAvatar from "./AccountAvatar.vue";

// #174: the avatar shows the chosen figure, or the initial without one; always decorative.

function render(props: {
  initial: string;
  avatar?: string | null;
}): Promise<string> {
  return renderToString(
    createSSRApp({ render: () => h(AccountAvatar, props) }),
  );
}

describe("avatar with a figure", () => {
  it("shows the picture without alt text instead of the initial", async () => {
    const html = await render({ initial: "L", avatar: "kaesi" });

    expect(html).toContain(`src="${figureSrc("kaesi")}"`);
    expect(html).toContain('alt=""');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("figure");
    expect(html).not.toContain(">L<");
  });

  it.each([null, undefined, "gibt-es-nicht"])(
    "shows the initial for %s",
    async (avatar) => {
      const html = await render({ initial: "L", avatar });

      expect(html).toContain(">L<");
      expect(html).toContain('aria-hidden="true"');
      expect(html).not.toContain("<img");
    },
  );
});

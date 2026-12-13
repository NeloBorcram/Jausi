<script lang="ts">
import { defineComponent, h } from "vue";

// Render function: the title slot goes straight into the h1 without fragment markers.
export default defineComponent({
  name: "HeroCard",
  props: {
    tone: {
      type: String as () => "violet" | "green",
      required: true,
    },
    variant: {
      type: String as () =>
        "list" | "detail" | "profile" | "profile-lg" | "text",
      required: true,
    },
  },
  setup(props, { slots }) {
    return () =>
      h(
        "section",
        {
          class: [
            "hero-card",
            `hero-card--${props.tone}`,
            `hero-card--${props.variant}`,
            {
              "hero-card--has-medallion": !!slots.medallion,
              "hero-card--has-corner": !!slots.corner,
            },
          ],
        },
        [
          slots.medallion
            ? h("div", { class: "hero-card__medallion" }, slots.medallion())
            : null,
          slots.corner
            ? h("div", { class: "hero-card__corner" }, slots.corner())
            : null,
          h("h1", { class: "hero-card__title" }, slots.title?.()),
          slots.subtitle
            ? h("p", { class: "hero-card__subtitle" }, slots.subtitle())
            : null,
          slots.chip
            ? h("p", { class: "hero-card__chip-row" }, [
                h("span", { class: "hero-card__chip" }, slots.chip()),
              ])
            : null,
          slots.actions
            ? h("div", { class: "hero-card__actions" }, slots.actions())
            : null,
        ],
      );
  },
});
</script>

<style scoped>
.hero-card {
  position: relative;
  padding: 20px 16px 18px;
  border-radius: 20px;
  color: #fff;
  /* prettier-ignore */
  box-shadow: 0 8px 24px rgba(74,52,112,.25);
  background-image:
    radial-gradient(rgba(255, 255, 255, 0.14) 1.5px, transparent 1.6px),
    var(--hero-gradient);
  background-size:
    22px 22px,
    auto;
}
.hero-card--violet {
  --hero-gradient: linear-gradient(135deg, #4a3470, #6b4c9a, #7d5aae);
}
.hero-card--green {
  --hero-gradient: linear-gradient(135deg, #2f5a0c, #3f6b12, #5a8a22);
}
.hero-card__medallion {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  border: 4px solid #fff;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);
}
.hero-card__medallion :deep(img) {
  width: 62px;
  height: 62px;
  border-radius: 50%;
  object-fit: contain;
}
.hero-card__title {
  margin: 0;
  color: #fff;
  font-size: clamp(22px, 7vw, 30px);
  font-weight: 800;
  line-height: 1.2;
}
.hero-card__subtitle {
  margin: 4px 0 0;
  color: #fff;
  font-size: 17px;
}
.hero-card__chip-row {
  margin: 12px 0 0;
}
.hero-card__chip {
  display: inline-block;
  padding: 4px 14px;
  border-radius: 999px;
  background: #ffd95a;
  color: #4a3270;
  font-size: 15px;
  font-weight: 800;
}
.hero-card__actions {
  margin-top: 12px;
}
.hero-card--has-medallion .hero-card__subtitle,
.hero-card--has-medallion .hero-card__title {
  padding-right: 92px;
}
.hero-card--has-corner .hero-card__title {
  padding-right: 60px;
}
.hero-card__corner {
  position: absolute;
  top: 12px;
  right: 12px;
}
.hero-card--profile .hero-card__title,
.hero-card--profile .hero-card__subtitle,
.hero-card--profile-lg .hero-card__title,
.hero-card--profile-lg .hero-card__subtitle {
  padding-right: 0;
}
.hero-card--profile,
.hero-card--profile-lg {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.hero-card--profile .hero-card__medallion,
.hero-card--profile-lg .hero-card__medallion {
  position: static;
  margin-bottom: 12px;
}
.hero-card--profile .hero-card__medallion {
  width: 104px;
  height: 104px;
}
.hero-card--profile .hero-card__medallion :deep(img) {
  width: 92px;
  height: 92px;
}
.hero-card--profile-lg .hero-card__medallion {
  width: 136px;
  height: 136px;
}
.hero-card--profile-lg .hero-card__medallion :deep(img) {
  width: 124px;
  height: 124px;
}
@media (max-width: 339.98px) {
  .hero-card__medallion {
    position: static;
    margin-bottom: 8px;
  }
  .hero-card--has-medallion .hero-card__title,
  .hero-card--has-medallion .hero-card__subtitle {
    padding-right: 0;
  }
}
</style>

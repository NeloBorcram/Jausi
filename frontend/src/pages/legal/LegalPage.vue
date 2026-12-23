<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import mascotUrl from "../../assets/kaesi.webp";
import {
  legalText,
  renderLegal,
  splitLegal,
  type LegalKind,
} from "../../legal";
import { icons, sectionIcons, type IconName } from "./legalIcons";

// The imprint is a single readable document. The privacy policy keeps the hero,
// glance card and accordion from mockup 175; from 800 px all privacy sections stay open.
const props = defineProps<{ kind: LegalKind }>();

const { t, locale } = useI18n();
const doc = computed(() => splitLegal(legalText(props.kind, locale.value)));
const preambleHtml = computed(() =>
  props.kind === "privacy" ? renderLegal(doc.value.preamble) : "",
);
const sections = computed(() =>
  doc.value.sections.map((section, i) => ({
    title: section.title,
    // Include the imprint lead-in in the first section.
    html: renderLegal(
      i === 0 && props.kind === "imprint" && doc.value.preamble
        ? `${doc.value.preamble}\n\n${section.markdown}`
        : section.markdown,
    ),
    icon: sectionIcons.privacy[i % sectionIcons.privacy.length]!,
    tone: i % 5,
  })),
);
// The glance card carries the lead-in notice of the privacy page.
const glanceRows: { icon: IconName; tone: string }[] = [
  { icon: "lock", tone: "violet" },
  { icon: "check", tone: "green" },
  { icon: "trash", tone: "orange" },
];

const WIDE = "(min-width: 800px)";
const mediaQuery =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(WIDE)
    : null;
const wide = ref(mediaQuery?.matches ?? false);
const root = ref<HTMLElement | null>(null);

function onMediaChange(event: MediaQueryListEvent): void {
  wide.value = event.matches;
  if (!event.matches) return;
  const all = root.value?.querySelectorAll("details");
  for (const details of Array.from(all ?? [])) {
    details.open = true;
  }
}
onMounted(() => mediaQuery?.addEventListener("change", onMediaChange));
onBeforeUnmount(() => mediaQuery?.removeEventListener("change", onMediaChange));

/** From 800 px the sections stay open: the summary does not toggle. */
function keepOpen(event: Event): void {
  if (wide.value) event.preventDefault();
}
</script>

<template>
  <div ref="root" class="legal-page">
    <article v-if="kind === 'imprint'" class="legal-imprint-document">
      <header class="legal-imprint-header">
        <h1>{{ t(`pages.${kind}.title`) }}</h1>
        <span v-if="doc.stand" class="legal-stand">{{
          t("pages.legal.stand", { date: doc.stand })
        }}</span>
      </header>
      <section
        v-for="section in sections"
        :key="section.title"
        class="legal-imprint-section"
      >
        <h2>{{ section.title }}</h2>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="legal-body" v-html="section.html" />
      </section>
    </article>
    <div v-else class="legal-hero">
      <div class="legal-hero-inner">
        <div class="legal-hero-text">
          <h1>{{ t(`pages.${kind}.title`) }}</h1>
          <span v-if="doc.stand" class="legal-stand">{{
            t("pages.legal.stand", { date: doc.stand })
          }}</span>
        </div>
        <div class="legal-medallion">
          <img :src="mascotUrl" alt="" width="80" height="80" />
        </div>
      </div>
    </div>
    <div v-if="kind === 'privacy'" class="legal-column">
      <section class="legal-glance">
        <h2>{{ t("pages.privacy.glance.title") }}</h2>
        <div v-for="(row, i) in glanceRows" :key="i" class="legal-glance-row">
          <span
            class="legal-icon"
            :class="`legal-icon--${row.tone}`"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" focusable="false">
              <path v-for="d in icons[row.icon]" :key="d" :d="d" />
            </svg>
          </span>
          <span>{{ t(`pages.privacy.glance.rows[${i}]`) }}</span>
        </div>
        <!-- html comes from the escaping renderer in src/legal; verified by legalPages.test.ts -->
        <!-- eslint-disable vue/no-v-html -->
        <div
          v-if="preambleHtml"
          class="legal-note legal-body"
          v-html="preambleHtml"
        />
        <!-- eslint-enable vue/no-v-html -->
      </section>
      <details
        v-for="(section, i) in sections"
        :key="section.title"
        class="legal-section"
        :open="wide || i === 0"
      >
        <summary @click="keepOpen">
          <span
            class="legal-icon"
            :class="`legal-icon--tone${section.tone}`"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" focusable="false">
              <path v-for="d in icons[section.icon]" :key="d" :d="d" />
            </svg>
          </span>
          <h2>{{ section.title }}</h2>
        </summary>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="legal-body" v-html="section.html" />
      </details>
    </div>
  </div>
</template>

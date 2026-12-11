import { nextTick, onMounted, onUnmounted, watch, type Ref } from "vue";

/** Space between the title and the chip beside it, in px. */
const CHIP_GAP = 8;

/**
 * Chip rule of the recipe cards (#172): the chip stays right in the first title line. Only when
 * the first word of the name does not fit beside it, the card gets `card--chip-below` and the
 * chip moves below the title. Measured again whenever the list or its width changes.
 */
export function useChipPlacement(
  list: Ref<HTMLElement | null>,
  source: () => unknown,
): void {
  function place(card: HTMLElement): void {
    const link = card.querySelector<HTMLElement>(".card-link");
    const chip = card.querySelector<HTMLElement>(".badge");
    card.classList.remove("card--chip-below");
    if (!link || !chip) return;
    card.style.setProperty("--chip-space", `${chip.offsetWidth + CHIP_GAP}px`);
    // Measured without breaks inside words: a first word that does not fit beside the chip
    // then moves below the reserved space instead of being split.
    card.classList.add("card--measuring");
    const text = Array.from(link.childNodes).find(
      (node) =>
        node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== "",
    );
    const word = text ? /\S+/.exec(text.textContent!) : null;
    let below = false;
    if (text && word) {
      const range = document.createRange();
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const rects = Array.from(range.getClientRects()).filter(
        (r) => r.width > 0,
      );
      const chipBox = chip.getBoundingClientRect();
      below =
        rects.length !== 1 ||
        rects[0]!.top >= chipBox.bottom ||
        rects[0]!.right > chipBox.left - CHIP_GAP / 2;
    }
    card.classList.remove("card--measuring");
    if (below) card.classList.add("card--chip-below");
  }

  function placeAll(): void {
    list.value
      ?.querySelectorAll<HTMLElement>(":scope > .card")
      .forEach((card) => place(card));
  }

  // Placed again when the list width or a chip size changes (e.g. larger text), but not for
  // the height changes the placement itself causes.
  let observer: ResizeObserver | undefined;
  let lastKey = "";
  function sizeKey(): string {
    const element = list.value;
    if (!element) return "";
    const chips = Array.from(
      element.querySelectorAll<HTMLElement>(".badge"),
      (chip) => chip.offsetWidth,
    );
    return [element.clientWidth, ...chips].join(",");
  }
  function observeAll(): void {
    if (!observer || !list.value) return;
    observer.disconnect();
    observer.observe(list.value);
    list.value
      .querySelectorAll(".badge")
      .forEach((chip) => observer!.observe(chip));
  }
  onMounted(() => {
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        const key = sizeKey();
        if (key === lastKey) return;
        lastKey = key;
        placeAll();
      });
    }
    void document.fonts?.ready.then(placeAll);
  });
  watch(
    [list, source],
    () =>
      void nextTick(() => {
        observeAll();
        placeAll();
        lastKey = sizeKey();
      }),
    { deep: true, flush: "post" },
  );
  onUnmounted(() => observer?.disconnect());
}

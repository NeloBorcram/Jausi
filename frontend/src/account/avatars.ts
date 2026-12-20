import apfi from "../assets/avatars/apfi.webp";
import banani from "../assets/avatars/banani.webp";
import beeri from "../assets/avatars/beeri.webp";
import brezi from "../assets/avatars/brezi.webp";
import broc from "../assets/avatars/broc.webp";
import kaesi from "../assets/avatars/kaesi.webp";
import moehrchen from "../assets/avatars/moehrchen.webp";
import peri from "../assets/avatars/peri.webp";
import semmi from "../assets/avatars/semmi.webp";

/** The nine mascot figures: code of the API and picture; names and sayings are in the language files. */
export const FIGURES = [
  { code: "moehrchen", src: moehrchen },
  { code: "apfi", src: apfi },
  { code: "banani", src: banani },
  { code: "beeri", src: beeri },
  { code: "brezi", src: brezi },
  { code: "broc", src: broc },
  { code: "kaesi", src: kaesi },
  { code: "peri", src: peri },
  { code: "semmi", src: semmi },
] as const;

/** Picture of a figure code; undefined for null (the initial) or an unknown code. */
export function figureSrc(code: string | null): string | undefined {
  return FIGURES.find((f) => f.code === code)?.src;
}

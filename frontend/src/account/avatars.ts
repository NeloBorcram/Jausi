import apfi from "../assets/avatars/apfi.webp";
import banani from "../assets/avatars/banani.webp";
import beeri from "../assets/avatars/beeri.webp";
import brezi from "../assets/avatars/brezi.webp";
import broc from "../assets/avatars/broc.webp";
import kaesi from "../assets/avatars/kaesi.webp";
import moehrchen from "../assets/avatars/moehrchen.webp";
import peri from "../assets/avatars/peri.webp";
import semmi from "../assets/avatars/semmi.webp";

/** The nine mascot figures: code of the API, picture and display name (the same in DE and EN). */
export const FIGURES = [
  { code: "moehrchen", name: "Möhrchen", src: moehrchen },
  { code: "apfi", name: "Apfi", src: apfi },
  { code: "banani", name: "Banani", src: banani },
  { code: "beeri", name: "Beeri", src: beeri },
  { code: "brezi", name: "Brezi", src: brezi },
  { code: "broc", name: "Broc", src: broc },
  { code: "kaesi", name: "Käsi", src: kaesi },
  { code: "peri", name: "Peri", src: peri },
  { code: "semmi", name: "Semmi", src: semmi },
] as const;

/** Picture of a figure code; undefined for null (the initial) or an unknown code. */
export function figureSrc(code: string | null): string | undefined {
  return FIGURES.find((f) => f.code === code)?.src;
}

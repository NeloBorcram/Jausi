/** The public landing page in the language of the app; ?lang= is read by that page. */
export function landingPageUrl(locale: string): string {
  return `https://jausi.at/?lang=${locale === "en" ? "en" : "de"}`;
}

/** Keep the public About page open even for returning app visitors. */
export function landingPageUrl(locale: string): string {
  return `https://jausi.at/?lang=${locale === "en" ? "en" : "de"}&about=1`;
}

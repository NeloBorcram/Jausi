// Display-only hint. Never use a browser hostname to make access decisions.
export function isStagingNoticeHost(hostname: string | undefined): boolean {
  return hostname?.toLowerCase() === "app-staging.jausi.at";
}

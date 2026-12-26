import { canOpenAdminConsole } from "./useAdminAccess";
import type { components } from "../api/schema";

/** Only these optional paths are recognized; arbitrary/admin keys remain hidden. */
export const experienceFlagKeys = [
  "preference-wizard",
  "starter-catalog",
  "starter-variants",
  "starter-pantry-matching",
  "pantry-quick-start",
] as const;
export type ExperienceFlagKey = (typeof experienceFlagKeys)[number];
export type ExperienceFlag = components["schemas"]["ExperienceFlag"];
export type ExperienceAudience = ExperienceFlag["audience"];

function knownKey(value: unknown): value is ExperienceFlagKey {
  return (
    typeof value === "string" && experienceFlagKeys.some((key) => key === value)
  );
}

export function canManageExperienceFlags(value: unknown): boolean {
  if (!canOpenAdminConsole(value)) return false;
  const roles = (value as { roles: string[] }).roles;
  return roles.includes("OWNER") || roles.includes("ADMIN");
}

function timestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(value)
  )
    return false;
  const ms = Date.parse(value);
  return (
    Number.isFinite(ms) &&
    new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19)
  );
}

export function parseExperienceFlags(value: unknown): ExperienceFlag[] | null {
  if (!Array.isArray(value) || value.length > experienceFlagKeys.length)
    return null;
  const seen = new Set<string>();
  const result: ExperienceFlag[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw))
      return null;
    const { key, audience, revision, enabledAt } = raw as Record<
      string,
      unknown
    >;
    if (
      Object.keys(raw).length !== 4 ||
      !knownKey(key) ||
      seen.has(key) ||
      (audience !== "NONE" && audience !== "NEW" && audience !== "ALL") ||
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      (enabledAt !== null && !timestamp(enabledAt)) ||
      (audience === "NEW" && enabledAt === null)
    )
      return null;
    seen.add(key);
    result.push({
      key,
      audience,
      revision,
      enabledAt: enabledAt as string | null,
    });
  }
  return result;
}

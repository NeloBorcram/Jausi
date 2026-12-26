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
export type BetaRoster = components["schemas"]["ExperienceBetaRoster"];
export const MAX_TARGETS = 100;
export const targetedAudiences: ExperienceAudience[] = ["BETA", "SELECTED"];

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

export function canManageExperienceTargets(value: unknown): boolean {
  if (!canManageExperienceFlags(value)) return false;
  const grant = value as Record<string, unknown>;
  return (
    grant.adminExperienceFlags === true &&
    grant.adminExperienceTargets === true &&
    grant.adminUsers === true
  );
}

export function parseTargetIds(value: unknown): number[] | null {
  if (
    !Array.isArray(value) ||
    value.length > MAX_TARGETS ||
    !value.every((id) => Number.isSafeInteger(id) && id > 0) ||
    new Set(value).size !== value.length
  )
    return null;
  return [...value].sort((a: number, b: number) => a - b);
}

export function sameTargetIds(
  a: readonly number[],
  b: readonly number[],
): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function validRevision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseBetaRoster(value: unknown): BetaRoster | null {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return null;
  const { revision, targetIds, ...extra } = value as Record<string, unknown>;
  if (Object.keys(extra).length || !validRevision(revision)) return null;
  const targets = parseTargetIds(targetIds);
  return targets === null ? null : { revision, targetIds: targets };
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
    const { key, audience, revision, enabledAt, targetIds } = raw as Record<
      string,
      unknown
    >;
    const hasTargets = Object.hasOwn(raw, "targetIds");
    const targets = hasTargets ? parseTargetIds(targetIds) : null;
    if (
      Object.keys(raw).length !== (hasTargets ? 5 : 4) ||
      (hasTargets && (audience !== "SELECTED" || targets === null)) ||
      !knownKey(key) ||
      seen.has(key) ||
      (audience !== "NONE" &&
        audience !== "NEW" &&
        audience !== "ALL" &&
        audience !== "BETA" &&
        audience !== "SELECTED") ||
      !validRevision(revision) ||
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
      ...(targets === null ? {} : { targetIds: targets }),
    });
  }
  return result;
}

import { canOpenAdminConsole } from "../account/useAdminAccess";
import type { SessionState } from "../account/useSession";

type HelpAudience = "moderator" | "admin" | "owner";

/** Documentation visibility, not an authorization check for mutations. */
export function helpAudience(
  session: SessionState,
  offline: boolean,
  permissions: unknown,
): HelpAudience[] {
  if (session !== "signedIn" || offline || !canOpenAdminConsole(permissions)) {
    return [];
  }
  const roles = (permissions as { roles: string[] }).roles;
  const audiences: HelpAudience[] = [];
  if (roles.includes("MODERATOR")) audiences.push("moderator");
  if (roles.includes("ADMIN") || roles.includes("OWNER"))
    audiences.push("admin");
  if (roles.includes("OWNER")) audiences.push("owner");
  return audiences;
}

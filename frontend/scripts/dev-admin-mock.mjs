// Synthetic read-only admin scenario for Vite's local development server; never an app auth mechanism.
import { readFileSync } from "node:fs";
let fixtures;
function localFixtures() {
  fixtures ??= JSON.parse(
    readFileSync(
      new URL("../../data/test/local-admin.json", import.meta.url),
      "utf8",
    ),
  );
  return fixtures;
}

export function adminMockResponse(method, path) {
  const url = new URL(path, "http://127.0.0.1");
  const response = (body, status = 200) => ({ status, body });
  if (!url.pathname.startsWith("/api/")) return null;
  if (method !== "GET") return response({ code: "FORBIDDEN", fields: [] }, 403);
  // Loaded only by the development middleware, never during a production build.
  const fixtures = localFixtures();
  switch (url.pathname) {
    case "/api/session":
      return response(fixtures.session);
    case "/api/auth/options":
      return response({ enabled: false, canMigrate: false, linked: false });
    case "/api/auth/permissions":
      return response({
        roles: ["USER", "ADMIN"],
        adminConsole: true,
        adminUsers: true,
      });
    case "/api/admin/audit":
      return response(fixtures.audit);
    case "/api/admin/users": {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      const limit = Number(url.searchParams.get("limit") ?? 25);
      if (
        q.length < 2 ||
        q.length > 254 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 50
      )
        return response({ code: "VALIDATION", fields: [] }, 400);
      return response({
        users: fixtures.users
          .filter((user) => user.email.includes(q))
          .slice(0, limit),
        truncated: true,
      });
    }
    default:
      return null;
  }
}

export function adminMockPlugin() {
  return {
    name: "jausi-local-admin-mock",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const result = adminMockResponse(request.method, request.url);
        if (!result) return next();
        response.writeHead(result.status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        response.end(JSON.stringify(result.body));
      });
    },
  };
}

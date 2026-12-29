import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, effectScope, type EffectScope } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory, createRouter } from "vue-router";
import { useAdminAccess } from "../../account/useAdminAccess";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
  useSession,
} from "../../account/useSession";
import { isOffline, request, type ResponseData } from "../../api/client";
import { i18n } from "../../i18n";
import AdminPage from "./AdminPage.vue";
import type { createAdminUserDirectory } from "../../account/useAdminUserDirectory";
import type { createAdminAudit } from "../../account/useAdminAudit";

// Exercise the same loaded composables the page uses in production. SSR does
// not click buttons, so load the directory and audit before rendering them.
const loaded = vi.hoisted(() => ({
  directory: undefined as unknown,
  audit: undefined as unknown,
}));

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  request: vi.fn(),
}));

vi.mock("../../account/useAdminUserDirectory", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("../../account/useAdminUserDirectory")
    >();
  return {
    ...original,
    createAdminUserDirectory: (
      ...args: Parameters<typeof createAdminUserDirectory>
    ) => loaded.directory ?? original.createAdminUserDirectory(...args),
  };
});

vi.mock("../../account/useAdminAudit", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../account/useAdminAudit")>();
  return {
    ...original,
    createAdminAudit: (...args: Parameters<typeof createAdminAudit>) =>
      loaded.audit ?? original.createAdminAudit(...args),
  };
});

const OWNER = {
  adminConsole: true,
  adminUsers: true,
  roles: ["USER", "OWNER"],
};
const MODERATOR = {
  adminConsole: true,
  adminUsers: false,
  roles: ["USER", "MODERATOR"],
};
const USERS: ResponseData<"/admin/users", "get"> = {
  users: [
    {
      accountId: 42,
      email: "first@example.org",
      enabled: true,
      roles: ["USER", "ADMIN"],
    },
    {
      accountId: 43,
      email: "second@example.org",
      enabled: false,
      roles: ["USER"],
    },
  ],
  truncated: true,
};
let scope: EffectScope;

beforeEach(() => {
  resetSession();
  isOffline.value = false;
  scope = effectScope();
  i18n.global.locale.value = "en";
  vi.mocked(request).mockReset();
});

afterEach(() => {
  scope.stop();
  loaded.directory = undefined;
  loaded.audit = undefined;
  resetSession();
  i18n.global.locale.value = "de";
});

async function permissions(grant: unknown): Promise<void> {
  confirmAccount("owner@example.org");
  vi.mocked(request).mockResolvedValue({ ok: true, data: grant } as never);
  await useAdminAccess().refresh();
  vi.mocked(request).mockClear();
}

async function render(): Promise<string> {
  const stub = { render: () => null };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/account", name: "account", component: stub }],
  });
  await router.push("/account");
  return (await renderToString(createSSRApp(AdminPage).use(router).use(i18n)))
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/ data-v-[a-f0-9]+(?:="")?/g, "");
}

async function directoryWith(data: ResponseData<"/admin/users", "get"> | null) {
  const { createAdminUserDirectory: create } = await vi.importActual<{
    createAdminUserDirectory: typeof createAdminUserDirectory;
  }>("../../account/useAdminUserDirectory");
  const directory = scope.run(() =>
    create(
      useSession(),
      useAdminAccess().permissions,
      async () =>
        data === null ? { ok: false, kind: "offline" } : { ok: true, data },
      sessionRevision,
      isOffline,
    ),
  )!;
  await directory.search("example.org");
  loaded.directory = directory;
  return directory;
}

describe("administration page", () => {
  it("offers monitoring only to effective owners and admins without eager requests", async () => {
    await permissions(OWNER);
    expect(await render()).toContain('href="#admin-monitoring"');
    expect(request).not.toHaveBeenCalled();
    await permissions({ ...OWNER, roles: ["USER", "ADMIN"] });
    expect(await render()).toContain('href="#admin-monitoring"');
    expect(request).not.toHaveBeenCalled();
    await permissions(MODERATOR);
    expect(await render()).not.toContain('href="#admin-monitoring"');
    expect(request).not.toHaveBeenCalled();
  });

  it("uses the user directory as the owner's only initial visible workspace", async () => {
    await permissions(OWNER);
    const html = await render();
    expect(html).toMatch(/href="#users-title"[^>]*aria-current="page"/);
    expect(html).not.toMatch(/href="#audit-title"[^>]*aria-current="page"/);
    const users = html.match(
      /<section[^>]*aria-labelledby="users-title"[^>]*>/,
    )?.[0];
    const audit = html.match(
      /<section[^>]*aria-labelledby="audit-title"[^>]*>/,
    )?.[0];
    expect(users).toBeDefined();
    expect(users).not.toContain("display:none");
    expect(audit).toContain("display:none");
  });

  it("defaults a moderator without user-directory access to the audit workspace", async () => {
    await permissions(MODERATOR);
    const html = await render();
    expect(html).toMatch(/href="#audit-title"[^>]*aria-current="page"/);
    expect(html).not.toContain('href="#users-title"');
  });

  it("does not render a directory or audit without a console grant", async () => {
    await permissions({
      adminConsole: false,
      adminUsers: true,
      roles: ["USER", "OWNER"],
    });
    const html = await render();
    expect(html).not.toContain('id="admin-title"');
    expect(html).not.toContain('id="users-title"');
    expect(html).not.toContain('id="audit-title"');
    expect(request).not.toHaveBeenCalled();
  });

  it("shows deduplicated permission response roles and read-only areas without additional requests", async () => {
    await permissions({ ...OWNER, roles: ["USER", "OWNER", "OWNER"] });
    const html = await render();
    const summary = html.match(
      /<section[^>]*aria-labelledby="admin-access-title"[^>]*>[\s\S]*?<\/section>/,
    )?.[0];
    expect(summary).toContain("Your administration access");
    expect(summary).toMatch(/Account actions\s*·\s*Disabled/);
    expect(summary).toMatch(/Role management\s*·\s*Disabled/);
    expect(summary).toContain("Roles from the last permission check");
    expect(summary?.match(/>Owner<\/li>/g)).toHaveLength(1);
    expect(summary).toContain("User directory (read-only)");
    expect(summary).toContain("Audit log (read-only)");
    expect(summary).toContain("Every request checks your permission again.");
    expect(summary).not.toContain("<button");
    expect(request).not.toHaveBeenCalled();
  });

  it("shows only the moderator's permitted areas and localizes the summary", async () => {
    await permissions(MODERATOR);
    i18n.global.locale.value = "de";
    const html = await render();
    expect(html).toContain("Dein Verwaltungszugriff");
    expect(html).toContain("Audit-Protokoll (nur lesen)");
    expect(html).not.toContain("Benutzerübersicht (nur lesen)");
    expect(request).not.toHaveBeenCalled();
  });

  it("hides the summary after loss of connectivity or invalid permissions", async () => {
    await permissions(OWNER);
    expect(await render()).toContain('id="admin-access-title"');
    isOffline.value = true;
    expect(await render()).not.toContain('id="admin-access-title"');
    isOffline.value = false;
    await permissions({ ...OWNER, roles: ["USER", "UNKNOWN", "OWNER"] });
    expect(await render()).not.toContain('id="admin-access-title"');
  });

  it("offers a labelled read-only search only to the explicitly authorized role", async () => {
    await permissions(OWNER);
    const html = await render();
    expect(html).toContain('id="users-title"');
    expect(html).toContain('for="admin-user-query"');
    expect(html).toContain('type="search"');
    expect(html).toContain('autocomplete="off"');
    expect(html).toContain('aria-describedby="admin-user-query-hint"');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled[^>]*>Search/);
    expect(html).toContain('id="audit-title"');
    expect(request).not.toHaveBeenCalled();
  });

  it("renders bounded account details, roles and enabled status with no edit actions", async () => {
    await permissions(OWNER);
    await directoryWith(USERS);
    const html = await render();
    expect(html).toContain("<h3>first@example.org</h3>");
    expect(html).toContain("<h3>second@example.org</h3>");
    expect(html).toContain("Account ID");
    expect(html).toContain("<dd>42</dd>");
    expect(html).toContain("<dd>43</dd>");
    expect(html).toContain("<dd>Enabled</dd>");
    expect(html).toContain("<dd>Disabled</dd>");
    expect(html).toContain("<dd>User, Administrator</dd>");
    expect(html).toContain(
      "Results may be limited by permissions or search limits.",
    );
    expect(html).toContain("Browse accounts");
    expect(html.match(/<button\b/g)).toHaveLength(5); // Browse, search, pagination and audit only
  });

  it("shows a clearly limited overview and one expandable read-only account detail", async () => {
    await permissions(OWNER);
    const directory = await directoryWith(USERS);
    directory.toggleAccount(43);
    const html = await render();
    expect(html).toContain("Status of displayed accounts");
    expect(html).toContain(
      "Results may be limited by permissions or search limits.",
    );
    const details = html.match(/<details\b[^>]*>/g) ?? [];
    expect(details).toHaveLength(2);
    expect(details[0]).not.toMatch(/\sopen(?:[\s=>])/);
    expect(details[1]).toMatch(/\sopen(?:[\s=>])/);
    expect(html.match(/<summary\b/g)).toHaveLength(2);
    expect(html).toContain("Browse accounts");
    expect(html.match(/<button\b/g)).toHaveLength(5);
    expect(request).not.toHaveBeenCalled();
  });

  it("hides the overview and account details after permission or session loss", async () => {
    await permissions(OWNER);
    const directory = await directoryWith(USERS);
    directory.toggleAccount(42);
    isOffline.value = true;
    const html = await render();
    expect(html).not.toContain("Status of displayed accounts");
    expect(html).not.toContain("first@example.org");
    expect(html).not.toContain("<details");
    expect(request).not.toHaveBeenCalled();
  });

  it("preserves audit access but does not show directory search for a moderator", async () => {
    await permissions(MODERATOR);
    const html = await render();
    expect(html).toContain('id="audit-title"');
    expect(html).not.toContain('id="users-title"');
    expect(html).not.toContain('id="admin-user-query"');
    expect(request).not.toHaveBeenCalled();
  });

  it("distinguishes an empty search from unavailable data without stale rows", async () => {
    await permissions(OWNER);
    await directoryWith({ users: [], truncated: false });
    expect(await render()).toContain("No matching accounts.");
    await directoryWith(null);
    const unavailable = await render();
    expect(unavailable).toContain("The user directory is unavailable.");
    expect(unavailable).not.toContain("No matching accounts.");
    expect(unavailable).not.toContain('class="user-results"');
  });

  it("continues rendering permitted audit events with translated action and outcome", async () => {
    await permissions(MODERATOR);
    const { createAdminAudit: create } = await vi.importActual<{
      createAdminAudit: typeof createAdminAudit;
    }>("../../account/useAdminAudit");
    const audit = scope.run(() =>
      create(
        useSession(),
        useAdminAccess().permissions,
        async () => ({
          ok: true,
          data: [
            {
              id: 1,
              actorAccountId: 42,
              targetAccountId: null,
              action: "AUDIT_READ",
              occurredAt: "2026-01-01T12:34:00Z",
              outcome: "SUCCESS",
            },
          ],
        }),
        sessionRevision,
        isOffline,
      ),
    )!;
    await audit.refresh();
    loaded.audit = audit;
    const html = await render();
    expect(html).toContain("Audit log read");
    expect(html).toContain("Success");
    expect(html).toContain("No target account");
    expect(html).toContain('datetime="2026-01-01T12:34:00Z"');
  });
});

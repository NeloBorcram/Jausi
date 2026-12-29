import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  defineComponent,
  nextTick,
  proxyRefs,
  reactive,
  ref,
  ssrContextKey,
  type Ref,
  type SetupContext,
} from "vue";
import { isOffline, request } from "../../api/client";
import {
  confirmAccount,
  resetSession,
  sessionRevision,
} from "../../account/useSession";
import { i18n } from "../../i18n";
import type { ExperienceFlagKey } from "../../account/experienceFlags";
import AdminOperationsPanel from "./AdminOperationsPanel.vue";
import AdminMonitoringPanel from "./AdminMonitoringPanel.vue";
import AdminUserRolePanel from "./AdminUserRolePanel.vue";
import AdminUserStatusPanel from "./AdminUserStatusPanel.vue";
import AdminUserExperienceAccessPanel from "./AdminUserExperienceAccessPanel.vue";

// The durable welcome-mail child has its own composable and Firefox/mobile fixture tests.
vi.mock("./AdminBetaWelcomeStatus.vue", () => ({
  default: { render: () => null },
}));
vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  request: vi.fn(),
}));
vi.mock("../../account/useAdminAccess", async (original) => ({
  ...(await original<typeof import("../../account/useAdminAccess")>()),
  useAdminAccess: () => access,
}));

const api = vi.mocked(request);
const access = { allowed: ref(true), permissions: ref<unknown>(null) };
const OWNER = {
  roles: ["USER", "OWNER"],
  adminConsole: true,
  adminUsers: true,
  adminActions: true,
  adminRoles: true,
  adminOperations: true,
  adminExperienceFlags: true,
  adminExperienceTargets: true,
};
const TARGET = {
  accountId: 7,
  email: "member@example.org",
  enabled: true,
  roles: ["USER"],
};
const ID = "00000000-0000-4000-8000-000000000001";
const TIME = "2026-12-25T10:00:00Z";
const EMPTY = {
  administrative: [],
  deletions: [],
  deletionEvents: [],
  canRetryDeletion: false,
};
const PENDING = {
  administrative: [
    {
      operationId: ID,
      actorId: 6,
      targetId: 7,
      action: "SUSPEND",
      role: null,
      occurredAt: TIME,
    },
  ],
  deletions: [{ operationId: ID, targetId: 7, requestedAt: TIME }],
  deletionEvents: [
    { operationId: ID, actorId: 6, phase: "REQUESTED", occurredAt: TIME },
  ],
  canRetryDeletion: true,
};
const SELECTED = {
  key: "shopping-list",
  audience: "SELECTED",
  revision: 3,
  enabledAt: null,
  targetIds: [9],
};
const ok = (data: unknown) => ({ ok: true, data }) as never;
const denied = { ok: false, kind: "error", status: 403 } as never;

/** Mount the real SFC setup in a Vue scope and render its SSR template against
 * those same bindings. The tests exercise component handlers and authorization
 * without a browser dependency; focus movement itself has browser fixtures. */
const { createApp } = createRenderer<object, object>({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert: () => {},
  remove: () => {},
  patchProp: () => {},
  setText: () => {},
  setElementText: () => {},
  parentNode: () => null,
  nextSibling: () => null,
});
type Sfc<Bindings> = {
  setup: (props: unknown, context: SetupContext) => Bindings;
  ssrRender: (
    context: unknown,
    push: (chunk: string) => void,
    parent: unknown,
    attrs: object,
    props: object,
    setup: object,
  ) => void;
};
let unmount: (() => void) | undefined;
function mount<Bindings extends object>(component: unknown, target = TARGET) {
  const panel = component as Sfc<Bindings>;
  const props = reactive({ target });
  const changed = vi.fn();
  let bindings!: Bindings;
  const app = createApp(
    defineComponent({
      emits: ["changed"],
      setup(_props, context) {
        bindings = panel.setup(props, context as SetupContext);
        return () => null;
      },
    }),
    { onChanged: changed },
  ).use(i18n);
  app.provide(ssrContextKey, { modules: new Set<string>() });
  app.mount({});
  unmount = () => app.unmount();
  function text() {
    let html = "";
    panel.ssrRender(
      {},
      (chunk) => (html += chunk),
      null,
      {},
      props,
      proxyRefs(bindings),
    );
    return html;
  }
  return { bindings, text, props, changed };
}
function button(html: string, label: string) {
  const node = html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
  expect(node, label).toBeDefined();
  return node!;
}
async function settle() {
  await Promise.resolve();
  await nextTick();
  await nextTick();
}
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

beforeEach(() => {
  resetSession();
  confirmAccount("owner@example.org");
  isOffline.value = false;
  access.permissions.value = OWNER;
  i18n.global.locale.value = "en";
  api.mockReset();
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  resetSession();
  isOffline.value = false;
  i18n.global.locale.value = "de";
});

type RoleBindings = {
  openConfirmation: (role: string) => Promise<void>;
  applyChange: () => Promise<void>;
  cancel: () => void;
};

describe("individual account role panel", () => {
  it("grants a role only after a visible selection and explicit confirmation", async () => {
    const panel = mount<RoleBindings>(AdminUserRolePanel);
    expect(panel.text()).toContain("Client roles");
    expect(button(panel.text(), "Grant Administrator")).not.toContain(
      "disabled",
    );
    await panel.bindings.applyChange();
    expect(api).not.toHaveBeenCalled();
    await panel.bindings.openConfirmation("ADMIN");
    expect(panel.text()).toContain(
      "Apply the selected role change to this account?",
    );
    panel.bindings.cancel();
    expect(panel.text()).toContain("Grant Administrator");
    expect(api).not.toHaveBeenCalled();
    await panel.bindings.openConfirmation("ADMIN");
    api.mockResolvedValueOnce(ok({ outcome: "COMPLETE" }));
    await panel.bindings.applyChange();
    expect(api).toHaveBeenCalledExactlyOnceWith(
      "post",
      "/admin/users/{targetId}/roles",
      { params: { targetId: 7 }, body: { role: "ADMIN", granted: true } },
    );
    expect(panel.changed).toHaveBeenCalledOnce();
    expect(panel.text()).toContain("Role change verified");
  });

  it("does not grant new roles to disabled accounts, but can revoke existing roles", async () => {
    const panel = mount<RoleBindings>(AdminUserRolePanel, {
      ...TARGET,
      enabled: false,
      roles: ["USER", "ADMIN"],
    });
    expect(button(panel.text(), "Grant Moderator")).toContain("disabled");
    expect(button(panel.text(), "Revoke Administrator")).not.toContain(
      "disabled",
    );
    await panel.bindings.openConfirmation("MODERATOR");
    await panel.bindings.applyChange();
    expect(api).not.toHaveBeenCalled();
    await panel.bindings.openConfirmation("ADMIN");
    api.mockResolvedValueOnce(denied);
    await panel.bindings.applyChange();
    expect(api).toHaveBeenCalledExactlyOnceWith(
      "post",
      "/admin/users/{targetId}/roles",
      { params: { targetId: 7 }, body: { role: "ADMIN", granted: false } },
    );
    expect(panel.text()).toContain("Result unknown");
    expect(panel.changed).not.toHaveBeenCalled();
    await panel.bindings.applyChange();
    expect(api).toHaveBeenCalledOnce();
  });

  it("offers only moderator changes to an authorized administrator", async () => {
    access.permissions.value = { ...OWNER, roles: ["USER", "ADMIN"] };
    const panel = mount<RoleBindings>(AdminUserRolePanel);
    expect(panel.text()).toContain("Grant Moderator");
    expect(panel.text()).not.toContain("Grant Administrator");
    expect(panel.text()).not.toContain("Grant Owner");
    expect(panel.text()).not.toContain("Grant Developer");
    await panel.bindings.openConfirmation("ADMIN");
    await panel.bindings.applyChange();
    expect(api).not.toHaveBeenCalled();
  });

  it("discards a prepared role change when permission disappears", async () => {
    const panel = mount<RoleBindings>(AdminUserRolePanel);
    await panel.bindings.openConfirmation("ADMIN");
    access.permissions.value = {
      ...OWNER,
      roles: ["USER", "ADMIN"],
      adminRoles: false,
    };
    expect(panel.text()).not.toContain("Client roles");
    await panel.bindings.applyChange();
    expect(api).not.toHaveBeenCalled();
  });
});

type StatusBindings = {
  openConfirmation: () => Promise<void>;
  cancelConfirmation: () => Promise<void>;
  applyChange: () => Promise<void>;
};

describe("individual account status panel", () => {
  it.each([true, false])(
    "confirms a status change for enabled=%s",
    async (enabled) => {
      const panel = mount<StatusBindings>(AdminUserStatusPanel, {
        ...TARGET,
        enabled,
      });
      const action = enabled ? "Suspend account" : "Resume account";
      expect(button(panel.text(), action)).not.toContain("disabled");
      await panel.bindings.openConfirmation();
      expect(panel.text()).toContain(
        enabled
          ? "Suspend this account and revoke its sessions?"
          : "Allow this account to sign in again?",
      );
      await panel.bindings.cancelConfirmation();
      expect(button(panel.text(), action)).toBeDefined();
      expect(api).not.toHaveBeenCalled();
      await panel.bindings.openConfirmation();
      api.mockResolvedValueOnce(ok({ outcome: "COMPLETE" }));
      await panel.bindings.applyChange();
      expect(api).toHaveBeenCalledExactlyOnceWith(
        "post",
        "/admin/users/{targetId}/status",
        { params: { targetId: 7 }, body: { enabled: !enabled } },
      );
      expect(panel.changed).toHaveBeenCalledOnce();
      expect(panel.text()).toContain("Change confirmed");
    },
  );

  it("shows an uncertain outcome without an automatic retry", async () => {
    const panel = mount<StatusBindings>(AdminUserStatusPanel);
    await panel.bindings.openConfirmation();
    api.mockResolvedValueOnce(denied);
    await panel.bindings.applyChange();
    expect(panel.text()).toContain("The outcome is uncertain");
    expect(panel.changed).not.toHaveBeenCalled();
    await panel.bindings.applyChange();
    expect(api).toHaveBeenCalledOnce();
  });

  it("losing connectivity hides the account controls and cancels confirmation", async () => {
    const panel = mount<StatusBindings>(AdminUserStatusPanel);
    await panel.bindings.openConfirmation();
    isOffline.value = true;
    expect(panel.text()).not.toContain("Change account status");
    await panel.bindings.applyChange();
    expect(api).not.toHaveBeenCalled();
  });
});

type OperationBindings = {
  load: () => Promise<void>;
  retry: (id: string, confirmed: boolean) => Promise<void>;
  confirmedOperation: Ref<string | null>;
};

describe("operator reconciliation panel", () => {
  it("shows nothing without OWNER operation permission", async () => {
    access.permissions.value = { ...OWNER, adminOperations: false };
    const panel = mount<OperationBindings>(AdminOperationsPanel);
    expect(panel.text()).not.toContain("Pending operations");
    await panel.bindings.load();
    expect(api).not.toHaveBeenCalled();
  });

  it("loads an empty snapshot and renders an unavailable result separately", async () => {
    const panel = mount<OperationBindings>(AdminOperationsPanel);
    expect(panel.text()).toContain("Read current state");
    const response = pending<never>();
    api.mockReturnValueOnce(response.promise);
    const work = panel.bindings.load();
    expect(panel.text()).toContain("Reading…");
    expect(button(panel.text(), "Read current state")).toContain("disabled");
    response.resolve(ok(EMPTY));
    await work;
    expect(panel.text()).toContain("No pending operations.");
    api.mockResolvedValueOnce(denied);
    await panel.bindings.load();
    expect(panel.text()).toContain("No reliable snapshot is available.");
  });

  it("renders verified pending operations, requires a deliberate retry and never sends twice", async () => {
    const panel = mount<OperationBindings>(AdminOperationsPanel);
    api.mockResolvedValueOnce(ok(PENDING));
    await panel.bindings.load();
    expect(panel.text()).toContain("Pending SUSPEND, account 7");
    expect(panel.text()).toContain("Pending deletion for account 7");
    expect(panel.text()).toContain("Recent deletion events");
    expect(panel.text()).toContain("Requested");
    const label = "Retry this deletion once";
    expect(button(panel.text(), label)).toContain("disabled");
    await panel.bindings.retry(ID, false);
    expect(api).toHaveBeenCalledOnce();
    panel.bindings.confirmedOperation.value = ID;
    expect(button(panel.text(), label)).not.toContain("disabled");
    const reply = pending<never>();
    api.mockReturnValueOnce(reply.promise);
    const work = panel.bindings.retry(ID, true);
    expect(panel.text()).toContain("Retrying the selected deletion…");
    expect(panel.bindings.confirmedOperation.value).toBeNull();
    reply.resolve(ok({ outcome: "COMPLETE" }));
    await work;
    expect(api).toHaveBeenLastCalledWith(
      "post",
      "/admin/operations/deletions/{operationId}/retry",
      { params: { operationId: ID }, body: { confirmed: true } },
    );
    expect(panel.text()).toContain("Deletion confirmed complete");
    await panel.bindings.retry(ID, true);
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("clears the confirmed target and pending snapshot on revocation", async () => {
    const panel = mount<OperationBindings>(AdminOperationsPanel);
    api.mockResolvedValueOnce(ok(PENDING));
    await panel.bindings.load();
    panel.bindings.confirmedOperation.value = ID;
    access.permissions.value = null;
    expect(panel.text()).not.toContain("Pending operations");
    expect(panel.bindings.confirmedOperation.value).toBeNull();
    await panel.bindings.retry(ID, true);
    expect(api).toHaveBeenCalledOnce();
  });
});

type ExperienceBindings = {
  refresh: () => Promise<void>;
  toggleBeta: () => Promise<void>;
  toggleSelected: (key: ExperienceFlagKey, member: boolean) => Promise<void>;
  betaNotification: Ref<boolean>;
};
function experienceLoad(ids: number[] = [9]) {
  api
    .mockResolvedValueOnce(ok([SELECTED]))
    .mockResolvedValueOnce(ok({ revision: 1, targetIds: ids }));
}

describe("individual feature and beta email panel", () => {
  it("defaults to a welcome email and reports relay acceptance without editing a role", async () => {
    experienceLoad();
    const panel = mount<ExperienceBindings>(AdminUserExperienceAccessPanel);
    await settle();
    expect(panel.text()).toContain("Shopping &amp; cooking (beta)");
    expect(panel.text()).toContain("Send beta welcome email");
    expect(panel.bindings.betaNotification.value).toBe(true);
    api.mockResolvedValueOnce(
      ok({
        revision: 2,
        targetIds: [7, 9],
        notification: { sent: 1, failed: 0, skipped: 0 },
      }),
    );
    await panel.bindings.toggleBeta();
    expect(api).toHaveBeenLastCalledWith("patch", "/admin/experience-beta", {
      body: { revision: 1, targetIds: [7, 9], sendNotification: true },
    });
    expect(panel.text()).toContain(
      "welcome email was accepted by the mail service",
    );
    expect(panel.changed).toHaveBeenCalledOnce();
    expect(panel.text()).not.toContain("Send beta welcome email");
  });

  it.each([
    [
      { sent: 0, failed: 1, skipped: 0 },
      "welcome email could not be confirmed",
    ],
    [{ sent: 0, failed: 0, skipped: 1 }, "welcome email was skipped"],
    [undefined, "email result was not confirmed"],
  ])(
    "retains membership and displays the actual notification result %j",
    async (notification, expected) => {
      experienceLoad();
      const panel = mount<ExperienceBindings>(AdminUserExperienceAccessPanel);
      await settle();
      api.mockResolvedValueOnce(
        ok({
          revision: 2,
          targetIds: [7, 9],
          ...(notification ? { notification } : {}),
        }),
      );
      await panel.bindings.toggleBeta();
      expect(panel.text()).toContain("Remove beta tester");
      expect(panel.text()).toContain(expected);
      expect(panel.changed).toHaveBeenCalledOnce();
    },
  );

  it("supports intentionally silent beta grants and independently targeted shopping access", async () => {
    experienceLoad();
    const panel = mount<ExperienceBindings>(AdminUserExperienceAccessPanel);
    await settle();
    panel.bindings.betaNotification.value = false;
    api.mockResolvedValueOnce(ok({ revision: 2, targetIds: [7, 9] }));
    await panel.bindings.toggleBeta();
    expect(api).toHaveBeenLastCalledWith("patch", "/admin/experience-beta", {
      body: { revision: 1, targetIds: [7, 9] },
    });
    api.mockResolvedValueOnce(
      ok({ ...SELECTED, revision: 4, targetIds: [7, 9] }),
    );
    await panel.bindings.toggleSelected("shopping-list", false);
    expect(api).toHaveBeenLastCalledWith(
      "patch",
      "/admin/experience-flags/{key}",
      {
        params: { key: "shopping-list" },
        body: { audience: "SELECTED", revision: 3, targetIds: [7, 9] },
      },
    );
    expect(panel.text()).toContain(
      "Remove access to Shopping &amp; cooking (beta)",
    );
    expect(panel.changed).toHaveBeenCalledTimes(2);
  });

  it("does not offer or send new membership to disabled accounts", async () => {
    experienceLoad();
    const panel = mount<ExperienceBindings>(AdminUserExperienceAccessPanel, {
      ...TARGET,
      enabled: false,
    });
    await settle();
    expect(panel.text()).toContain("This account is disabled");
    expect(panel.text()).not.toContain("Send beta welcome email");
    expect(button(panel.text(), "Make beta tester")).toContain("disabled");
    await panel.bindings.toggleBeta();
    await panel.bindings.toggleSelected("shopping-list", false);
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("drops targeted features during a session change and reloads for a newly confirmed session", async () => {
    experienceLoad();
    const panel = mount<ExperienceBindings>(AdminUserExperienceAccessPanel);
    await settle();
    panel.bindings.betaNotification.value = false;
    experienceLoad();
    sessionRevision.value++;
    await settle();
    expect(panel.bindings.betaNotification.value).toBe(true);
    expect(api).toHaveBeenCalledTimes(4);
    access.permissions.value = null;
    await settle();
    expect(panel.text()).not.toContain("Feature access");
    await panel.bindings.refresh();
    expect(api).toHaveBeenCalledTimes(4);
  });
});

type MonitoringBindings = {
  refresh: () => Promise<void>;
};

const runtime = {
  uptimeSeconds: 180,
  heapUsedBytes: 1024 ** 3,
  heapMaxBytes: 2 * 1024 ** 3,
};

describe("private system monitoring panel", () => {
  it("loads the current private snapshot and renders host data without assuming health", async () => {
    api.mockResolvedValueOnce(
      ok({
        ...runtime,
        host: {
          checkedAt: TIME,
          cpuPercent: 12.5,
          memoryUsedBytes: 2 * 1024 ** 3,
          memoryTotalBytes: 4 * 1024 ** 3,
          diskUsedBytes: 10 * 1024 ** 3,
          diskTotalBytes: 20 * 1024 ** 3,
          services: [{ id: "PROD_APP", state: "RUNNING" }],
          backups: [
            { id: "PROD_APP", lastVerifiedAt: TIME },
            { id: "STAGE_APP" },
          ],
        },
      }),
    );
    const panel = mount<MonitoringBindings>(AdminMonitoringPanel);
    await settle();
    expect(api).toHaveBeenCalledExactlyOnceWith("get", "/admin/monitoring");
    expect(panel.text()).toContain("3 min");
    expect(panel.text()).toContain("1 / 2 GiB");
    expect(panel.text()).toContain("12.5%");
    expect(panel.text()).toContain("Running (health not verified)");
    expect(panel.text()).toContain("Unknown");
  });

  it("shows unknown host data and clears obsolete data after failed reads", async () => {
    api.mockResolvedValueOnce(ok(runtime));
    const panel = mount<MonitoringBindings>(AdminMonitoringPanel);
    await settle();
    expect(panel.text()).toContain("Host collector is not connected");
    api.mockResolvedValueOnce(denied);
    await panel.bindings.refresh();
    expect(panel.text()).not.toContain("1 / 2 GiB");
    expect(panel.text()).toContain("System status is unavailable.");
    api.mockRejectedValueOnce(new Error("network"));
    await panel.bindings.refresh();
    expect(panel.text()).toContain("System status is unavailable.");
  });

  it("discards late data after permission or connectivity loss", async () => {
    const delayed = pending<never>();
    api.mockReturnValueOnce(delayed.promise);
    const panel = mount<MonitoringBindings>(AdminMonitoringPanel);
    expect(panel.text()).toContain("Loading system status");
    access.permissions.value = null;
    delayed.resolve(ok(runtime));
    await settle();
    expect(panel.text()).not.toContain("1 / 2 GiB");
    api.mockClear();
    isOffline.value = true;
    await panel.bindings.refresh();
    expect(api).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { request, onUnauthenticated } from "../api/client";
import { createAdminUserStatus } from "./adminUserStatus";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", { cookie: "XSRF-TOKEN=synthetic-token" });
  onUnauthenticated(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  onUnauthenticated(() => {});
});

// Run the same real request adapter as the panel: mocked submit results alone
// cannot catch domain outcomes lost at the HTTP/error parsing boundary.
describe("admin status domain results through the real API client", () => {
  it.each([
    [200, "BUSY", "busy"],
    [200, "COMPLETE", "complete"],
    [200, "CONFIRMED_FAILURE", "failed"],
    [202, "PENDING", "pending"],
  ] as const)(
    "HTTP%i %s reaches the distinct %s state",
    async (httpStatus, outcome, expected) => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ outcome }), { status: httpStatus }),
      );
      const scope = effectScope();
      try {
        const action = scope.run(() =>
          createAdminUserStatus(
            {
              state: ref<"unknown" | "signedIn" | "signedOut">("signedIn"),
              email: ref("owner@example.org"),
            },
            ref({
              roles: ["USER", "OWNER"],
              adminConsole: true,
              adminUsers: true,
              adminActions: true,
            }),
            ref({
              accountId: 8,
              email: "member@example.org",
              enabled: true,
              roles: ["USER"],
            }),
            async (accountId, enabled) => {
              const result = await request(
                "post",
                "/admin/users/{targetId}/status" as never,
                { params: { targetId: accountId }, body: { enabled } } as never,
              );
              return result.ok ? result.data : null;
            },
            ref(0),
            ref(false),
          ),
        )!;
        action.prepare(false);
        await action.confirm();
        expect(action.status.value).toBe(expected);
        if (outcome !== "COMPLETE")
          expect(action.status.value).not.toBe("complete");
        expect(fetchMock).toHaveBeenCalledOnce();
        expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/admin/users/8/status");
        expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
          enabled: false,
        });
      } finally {
        scope.stop();
      }
    },
  );
});

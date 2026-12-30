<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { sessionRevision, useSession } from "../../account/useSession";
import { integrationRequest } from "../../api/client";
import type { components } from "../../api/schema";
import { writesBlocked } from "../../offline/offlineStatus";

type Consent = components["schemas"]["RecipeOAuthConsent"];
type Status = "loading" | "ready" | "unavailable" | "offline" | "failed";
const allowedScopes = new Set([
  "ingredients:read",
  "recipes:read",
  "recipes:write",
  "catalog:drafts:write",
  "offline_access",
]);

const { t } = useI18n();
const { state } = useSession();
const pending = shallowRef<Consent | null>(null);
const status = ref<Status>("loading");
const busy = ref(false);
let mounted = false;
let started = false;
let generation = 0;
let revision = -1;

function validConsent(value: Consent): boolean {
  return (
    !!value &&
    typeof value.requestId === "string" &&
    value.requestId.length > 0 &&
    typeof value.clientId === "string" &&
    value.clientId.length > 0 &&
    Array.isArray(value.scopes) &&
    value.scopes.length > 0 &&
    new Set(value.scopes).size === value.scopes.length &&
    value.scopes.every((scope) => allowedScopes.has(scope))
  );
}

function isCurrent(run: number): boolean {
  return (
    mounted &&
    run === generation &&
    revision === sessionRevision.value &&
    state.value === "signedIn" &&
    !writesBlocked.value
  );
}

function invalidate(next: Status = "unavailable"): void {
  generation++;
  pending.value = null;
  busy.value = false;
  status.value = next;
}

async function load(): Promise<void> {
  const run = ++generation;
  status.value = "loading";
  const result = await integrationRequest("get", "/v1/recipe-oauth/consent");
  if (!isCurrent(run)) return;
  if (result.ok && validConsent(result.data)) {
    pending.value = result.data;
    status.value = "ready";
  } else
    invalidate(
      !result.ok && result.kind === "offline" ? "offline" : "unavailable",
    );
}

function synchronize(): void {
  if (!mounted) return;
  if (started) {
    // An authorization request must never survive losing its issuing browser session.
    if (
      revision !== sessionRevision.value ||
      state.value !== "signedIn" ||
      writesBlocked.value
    )
      invalidate(writesBlocked.value ? "offline" : "unavailable");
    return;
  }
  if (writesBlocked.value) {
    status.value = "offline";
    return;
  }
  if (state.value !== "signedIn") {
    status.value = state.value === "unknown" ? "loading" : "unavailable";
    return;
  }
  started = true;
  revision = sessionRevision.value;
  void load();
}

function pageHidden(): void {
  // A page restored from the browser's back/forward cache needs a new request.
  started = true;
  invalidate();
}

watch([state, sessionRevision, writesBlocked], synchronize, { flush: "sync" });
onMounted(() => {
  mounted = true;
  window.addEventListener("pagehide", pageHidden);
  synchronize();
});
onBeforeUnmount(() => {
  mounted = false;
  window.removeEventListener("pagehide", pageHidden);
  invalidate();
});

function validCallback(value: unknown, approved: boolean): value is string {
  // The backend owns the exact registered redirect URI allowlist. The browser
  // additionally refuses anything other than a clean absolute HTTPS URL.
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const url = new URL(value);
    const query = url.searchParams;
    const one = (key: string) =>
      query.getAll(key).length === 1 && !!query.get(key);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      one("state") &&
      one("iss") &&
      (approved
        ? one("code") && !query.has("error")
        : one("error") &&
          query.get("error") === "access_denied" &&
          !query.has("code"))
    );
  } catch {
    return false;
  }
}

async function decide(approved: boolean): Promise<void> {
  if (!pending.value || busy.value || !isCurrent(generation)) return;
  const requestId = pending.value.requestId;
  const run = ++generation;
  busy.value = true;
  const result = await integrationRequest("post", "/v1/recipe-oauth/consent", {
    body: { requestId, approved },
  });
  if (!isCurrent(run)) return;
  if (!result.ok || !validCallback(result.data?.redirectUri, approved)) {
    invalidate(!result.ok && result.kind === "offline" ? "offline" : "failed");
    return;
  }
  // No redirect URL or code from query parameters or local storage is accepted.
  // Never leave an approved request visible in this page's history.
  pending.value = null;
  status.value = "loading";
  try {
    window.location.replace(result.data.redirectUri);
  } catch {
    invalidate("failed");
  }
}
</script>

<template>
  <section
    class="surface oauth-consent"
    :aria-busy="busy || status === 'loading'"
  >
    <h1>{{ t("recipeIntegration.oauthConsent.title") }}</h1>
    <template v-if="pending && status === 'ready'">
      <p>{{ t("recipeIntegration.oauthConsent.client") }}</p>
      <p class="oauth-client">
        <strong>{{ pending.clientId }}</strong>
      </p>
      <h2>{{ t("recipeIntegration.oauthConsent.permissions") }}</h2>
      <ul class="oauth-scopes">
        <li v-for="scope in pending.scopes" :key="scope">
          {{ t(`recipeIntegration.scope.${scope}`) }}
        </li>
      </ul>
      <p>
        {{
          t(
            pending.scopes.includes("offline_access")
              ? "recipeIntegration.oauthConsent.offlineHelp"
              : "recipeIntegration.oauthConsent.help",
          )
        }}
      </p>
      <div class="oauth-consent-actions">
        <button
          class="btn-secondary"
          type="button"
          :disabled="busy || writesBlocked"
          @click="decide(false)"
        >
          {{ t("recipeIntegration.oauthConsent.deny") }}
        </button>
        <button
          class="btn-primary"
          type="button"
          :disabled="busy || writesBlocked"
          @click="decide(true)"
        >
          {{ t("recipeIntegration.oauthConsent.approve") }}
        </button>
      </div>
    </template>
    <p v-else-if="status === 'loading'" role="status">
      {{ t("recipeIntegration.oauthConsent.loading") }}
    </p>
    <p v-else-if="status === 'offline'" role="status">
      {{ t("recipeIntegration.oauthConsent.offline") }}
    </p>
    <p v-else-if="status === 'failed'" role="alert">
      {{ t("recipeIntegration.oauthConsent.failed") }}
    </p>
    <p v-else role="status">
      {{ t("recipeIntegration.oauthConsent.unavailable") }}
    </p>
  </section>
</template>

<style scoped>
.oauth-consent {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3);
  min-width: 0;
}
.oauth-client {
  overflow-wrap: anywhere;
}
.oauth-scopes {
  display: grid;
  gap: var(--space-2);
  padding-inline-start: var(--space-3);
}
.oauth-consent-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>

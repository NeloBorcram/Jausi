import { computed, onScopeDispose, readonly, ref, watch, type Ref } from "vue";
import type { Session } from "./useSession";

type Feature = {
  key: "developer-preview";
  visibility: "VISIBLE_LOCKED" | "VISIBLE_TOGGLEABLE";
  enabled: boolean;
};
type Snapshot = { tier: "BASIC" | "BETA" | "FULL" | null; features: Feature[] };
type Status = "idle" | "loading" | "ready" | "unavailable";

function exactFields(
  value: unknown,
  fields: string[],
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  );
}

function snapshot(value: unknown): Snapshot | null {
  if (!exactFields(value, ["tier", "features"])) return null;
  if (
    value.tier !== null &&
    (typeof value.tier !== "string" ||
      !["BASIC", "BETA", "FULL"].includes(value.tier))
  )
    return null;
  if (!Array.isArray(value.features) || value.features.length > 1) return null;
  if (value.tier === null && value.features.length) return null;
  const features: Feature[] = [];
  for (const feature of value.features) {
    if (
      !exactFields(feature, ["key", "visibility", "enabled"]) ||
      feature.key !== "developer-preview" ||
      (feature.visibility !== "VISIBLE_LOCKED" &&
        feature.visibility !== "VISIBLE_TOGGLEABLE") ||
      typeof feature.enabled !== "boolean"
    )
      return null;
    features.push({
      key: feature.key,
      visibility: feature.visibility,
      enabled: feature.enabled,
    });
  }
  return { tier: value.tier as Snapshot["tier"], features };
}

/** These transient hints never enter the offline cache or grant a permission. */
export function createFeaturePreferences(
  session: Pick<Session, "state" | "email">,
  load: () => Promise<unknown>,
  save: (feature: string, enabled: boolean) => Promise<unknown>,
  revision: Readonly<Ref<number>>,
  offline: Readonly<Ref<boolean>>,
) {
  const tier = ref<Snapshot["tier"]>(null);
  const features = ref<Feature[]>([]);
  const status = ref<Status>("idle");
  const saving = ref(false);
  const allowed = computed(
    () =>
      session.state.value === "signedIn" &&
      !!session.email.value &&
      !offline.value,
  );
  let generation = 0;

  function invalidate(): void {
    generation++;
    tier.value = null;
    features.value = [];
    status.value = "idle";
    saving.value = false;
  }

  function adopt(value: unknown): void {
    const result = snapshot(value);
    tier.value = result?.tier ?? null;
    features.value = result?.features ?? [];
    status.value = result ? "ready" : "unavailable";
  }

  async function refresh(): Promise<void> {
    if (saving.value) return;
    invalidate();
    if (!allowed.value) return;
    const run = generation;
    status.value = "loading";
    try {
      const result = await load();
      if (run === generation && allowed.value) adopt(result);
    } catch {
      if (run === generation && allowed.value) adopt(null);
    }
  }

  async function setEnabled(key: string, enabled: boolean): Promise<void> {
    if (
      !allowed.value ||
      saving.value ||
      status.value !== "ready" ||
      typeof enabled !== "boolean"
    )
      return;
    const control = features.value.find((row) => row.key === key);
    if (!control || control.visibility !== "VISIBLE_TOGGLEABLE") return;
    const run = generation;
    saving.value = true;
    try {
      const result = await save(key, enabled);
      if (run === generation && allowed.value) adopt(result);
    } catch {
      if (run === generation && allowed.value) adopt(null);
    } finally {
      if (run === generation) saving.value = false;
    }
  }

  watch([session.state, session.email, revision, offline], invalidate, {
    flush: "sync",
  });
  onScopeDispose(invalidate);
  return {
    allowed,
    tier: readonly(tier),
    features: readonly(features),
    status: readonly(status),
    saving: readonly(saving),
    refresh,
    setEnabled,
    invalidate,
  };
}

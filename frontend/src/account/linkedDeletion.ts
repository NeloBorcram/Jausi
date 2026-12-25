import { ref, type Ref } from "vue";

type Capability = { enabled: boolean; linked: boolean; canConfirm: boolean };
type Api = {
  read: () => Promise<unknown>;
  start: () => Promise<unknown>;
  remove: () => Promise<unknown>;
};
export function createLinkedDeletion(
  api: Api,
  revision: Ref<number>,
  navigate: (url: string) => void,
  completed: (status: "COMPLETE" | "PENDING") => void,
) {
  const capability = ref<Capability | null>(null);
  const busy = ref(false);
  const failed = ref(false);
  let epoch = 0;
  const reset = () => {
    epoch++;
    capability.value = null;
    busy.value = false;
    failed.value = false;
  };
  async function load() {
    const lease = revision.value;
    const generation = epoch;
    try {
      const value = (await api.read()) as Partial<Capability> | null;
      if (lease !== revision.value || generation !== epoch) return;
      capability.value =
        value &&
        typeof value.enabled === "boolean" &&
        typeof value.linked === "boolean" &&
        typeof value.canConfirm === "boolean"
          ? (value as Capability)
          : null;
    } catch {
      if (lease === revision.value && generation === epoch) {
        capability.value = null;
        failed.value = true;
      }
    }
  }
  async function start() {
    if (busy.value || !capability.value?.enabled) return;
    const lease = revision.value;
    const generation = epoch;
    busy.value = true;
    failed.value = false;
    try {
      const value = (await api.start()) as {
        authorizationUrl?: unknown;
      } | null;
      if (lease !== revision.value || generation !== epoch) return;
      capability.value = null;
      if (value?.authorizationUrl !== "/oauth2/authorization/keycloak") {
        failed.value = true;
        return;
      }
      navigate(value.authorizationUrl);
    } catch {
      if (lease === revision.value && generation === epoch) {
        failed.value = true;
        capability.value = null;
      }
    } finally {
      if (lease === revision.value && generation === epoch) busy.value = false;
    }
  }
  async function remove(confirmed: boolean) {
    if (
      busy.value ||
      !confirmed ||
      !capability.value?.enabled ||
      !capability.value.canConfirm
    )
      return;
    const lease = revision.value;
    const generation = epoch;
    busy.value = true;
    failed.value = false;
    try {
      const value = (await api.remove()) as { status?: unknown } | null;
      if (lease !== revision.value || generation !== epoch) return;
      capability.value = null;
      if (value?.status === "COMPLETE" || value?.status === "PENDING")
        completed(value.status);
      else failed.value = true;
    } catch {
      if (lease === revision.value && generation === epoch) {
        failed.value = true;
        capability.value = null;
      }
    } finally {
      if (lease === revision.value && generation === epoch) busy.value = false;
    }
  }
  return { capability, busy, failed, load, start, remove, reset };
}

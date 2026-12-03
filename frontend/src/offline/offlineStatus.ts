import { computed, onUnmounted, ref, watch, watchEffect } from "vue";
import { isOffline } from "../api/client";

/**
 * The one offline banner of the app (US-30): shown while the server is unreachable or the
 * current page shows the local copy. Write actions are blocked as long as it is shown.
 */

/** Time of the local copy the current page shows; null when the page shows live data. */
const pageSince = ref<Date | null>(null);
/** Time of the last copy shown since the connection was lost; kept for pages without data. */
const lastSince = ref<Date | null>(null);
let owner: symbol | null = null;

watch(isOffline, (offline) => {
  if (!offline) lastSince.value = null;
});

/** true while changes are not possible: no connection or the page shows the local copy. */
export const writesBlocked = computed(
  () => isOffline.value || pageSince.value !== null,
);

/** Time shown in the banner; null shows the plain "no connection" text. */
export const bannerSince = computed(
  () => pageSince.value ?? (isOffline.value ? lastSince.value : null),
);

/** For pages that may show the local copy: reports its time to the banner while mounted. */
export function useOfflineCopy(since: () => Date | null): void {
  const me = Symbol("page");
  owner = me;
  watchEffect(() => {
    const value = since();
    if (owner !== me) return;
    pageSince.value = value;
    if (value !== null) lastSince.value = value;
  });
  onUnmounted(() => {
    if (owner !== me) return;
    owner = null;
    pageSince.value = null;
  });
}

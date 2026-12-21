import { ref } from "vue";

/** Id of the ingredient card whose unit suggestions are open; at most one at a time. */
export const openPills = ref<string | null>(null);

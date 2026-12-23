import { onMounted, ref } from "vue";
import { request, type ResponseData } from "../api/client";

type Options = ResponseData<"/auth/options", "get">;

export const identityLoginUrl = "/oauth2/authorization/keycloak";

/** The server enables centralized identity; never infer permission from a UI flag. */
export function useIdentity() {
  const options = ref<Options | null>(null);
  const failed = ref(false);
  onMounted(async () => {
    const result = await request("get", "/auth/options");
    if (result.ok) options.value = result.data;
  });
  async function migrate(replacementEmail?: string): Promise<void> {
    failed.value = false;
    const result = replacementEmail
      ? await request("post", "/auth/migrate", { body: { replacementEmail } })
      : await request("post", "/auth/migrate");
    if (result.ok) window.location.assign(identityLoginUrl);
    else failed.value = true;
  }
  return { options, failed, migrate };
}

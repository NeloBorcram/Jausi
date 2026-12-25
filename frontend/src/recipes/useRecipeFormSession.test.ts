import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent } from "vue";
import { confirmAccount, resetSession } from "../account/useSession";
import { isOffline, request } from "../api/client";
import { TOMATENREIS, apiError, ok } from "./testData";
import { useRecipeForm, type RecipeForm } from "./useRecipeForm";

// The input belongs to one account: checked before each save and again on return to the tab.

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));

const requestMock = vi.mocked(request);

const OWNER = "anna@example.test";
const OTHER = "ben@example.test";

const OFFLINE = { ok: false, kind: "offline" };
const NO_SESSION = apiError(401, "UNAUTHENTICATED");

function signedInAs(email: string) {
  return ok({ email });
}

function answer(...results: unknown[]): void {
  for (const result of results) {
    requestMock.mockResolvedValueOnce(result as never);
  }
}

function paths(): string[] {
  return requestMock.mock.calls.map(([method, path]) => `${method} ${path}`);
}

function filled(form: RecipeForm): RecipeForm {
  form.name.value = "Tomatenreis";
  form.instructions.value = "Reis kochen.";
  form.addIngredient({ id: 108, name: "Reis" });
  return form;
}

beforeEach(() => {
  requestMock.mockReset();
  resetSession();
  isOffline.value = false;
  confirmAccount(OWNER);
});

afterEach(() => {
  isOffline.value = false;
});

describe("account check before a save", () => {
  it("saves after the server confirmed the same account", async () => {
    answer(signedInAs(OWNER), ok(TOMATENREIS));
    const form = filled(useRecipeForm());

    expect(await form.save()).toEqual(TOMATENREIS);

    expect(paths()).toEqual(["get /session", "post /recipes"]);
    expect(form.sessionProblem.value).toBeNull();
  });

  it("writes nothing when another account signed in meanwhile", async () => {
    answer(signedInAs(OTHER));
    const form = filled(useRecipeForm());

    expect(await form.save()).toBeNull();

    expect(paths()).toEqual(["get /session"]);
    expect(form.sessionProblem.value).toBe("otherAccount");
    expect(form.name.value).toBe("Tomatenreis");
    expect(form.saving.value).toBe(false);
  });

  it("writes nothing without a connection and says so", async () => {
    answer(OFFLINE);
    const form = filled(useRecipeForm());

    expect(await form.save()).toBeNull();

    expect(paths()).toEqual(["get /session"]);
    expect(form.failure.value).toEqual({ kind: "offline" });
    expect(isOffline.value).toBe(true);
    expect(form.saving.value).toBe(false);
  });

  it("writes nothing when the check fails on the server", async () => {
    answer(apiError(500, "INTERNAL"));
    const form = filled(useRecipeForm());

    expect(await form.save()).toBeNull();

    expect(paths()).toEqual(["get /session"]);
    expect(form.failure.value).not.toBeNull();
    expect(isOffline.value).toBe(false);
  });

  it("keeps the input when the session is gone, also on the next try", async () => {
    answer(NO_SESSION, NO_SESSION, NO_SESSION);
    const form = filled(useRecipeForm());

    expect(await form.save()).toBeNull();
    expect(form.sessionProblem.value).toBe("signedOut");
    expect(await form.save()).toBeNull();

    // Once the expiry is known, nothing is sent to /recipes any more.
    expect(paths()).toEqual(["get /session", "post /recipes", "get /session"]);
    expect(form.sessionProblem.value).toBe("signedOut");
    expect(form.name.value).toBe("Tomatenreis");
  });

  it("never saves into another account after the session expired", async () => {
    answer(NO_SESSION, NO_SESSION, signedInAs(OTHER));
    const form = filled(useRecipeForm());
    await form.save();

    expect(await form.save()).toBeNull();

    expect(form.sessionProblem.value).toBe("otherAccount");
    expect(paths()).toEqual(["get /session", "post /recipes", "get /session"]);
  });
});

describe("return to the tab while a session message shows", () => {
  // A component instance without a DOM: the renderer discards all nodes.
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

  let tabWindow: EventTarget;
  let tabDocument: EventTarget & { visibilityState: string };
  let unmount: () => void;

  beforeEach(() => {
    tabWindow = new EventTarget();
    tabDocument = Object.assign(new EventTarget(), {
      visibilityState: "visible",
    });
    vi.stubGlobal("window", tabWindow);
    vi.stubGlobal("document", tabDocument);
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
  });

  function mountForm(): RecipeForm {
    let form!: RecipeForm;
    const app = createApp(
      defineComponent({
        setup() {
          form = useRecipeForm();
          return () => null;
        },
      }),
    );
    app.mount({});
    let mounted = true;
    unmount = () => {
      if (mounted) app.unmount();
      mounted = false;
    };
    return form;
  }

  /** A mounted form whose save found no session. */
  async function expiredForm(): Promise<RecipeForm> {
    const form = filled(mountForm());
    answer(NO_SESSION, NO_SESSION);
    await form.save();
    requestMock.mockClear();
    return form;
  }

  const focus = () => tabWindow.dispatchEvent(new Event("focus"));
  const visibility = (state: string) => {
    tabDocument.visibilityState = state;
    tabDocument.dispatchEvent(new Event("visibilitychange"));
  };
  const settled = () => new Promise((resolve) => setTimeout(resolve));

  it("keeps a reused-email account blocked on focus until the original stable ID returns", async () => {
    confirmAccount(OWNER, null, "41");
    const form = await expiredForm();
    answer(
      ok({ email: OWNER, accountId: "42" }),
      ok({ email: OWNER, accountId: "41" }),
    );
    focus();
    await settled();
    expect(form.sessionProblem.value).toBe("otherAccount");
    focus();
    await settled();
    expect(form.sessionProblem.value).toBeNull();
  });

  it("removes the message once the same account is signed in again", async () => {
    const form = await expiredForm();
    answer(signedInAs(OWNER));

    focus();
    await settled();

    expect(paths()).toEqual(["get /session"]);
    expect(form.sessionProblem.value).toBeNull();
  });

  it("follows each later change of the account", async () => {
    const form = await expiredForm();
    answer(signedInAs(OTHER), signedInAs(OWNER));

    focus();
    await settled();
    expect(form.sessionProblem.value).toBe("otherAccount");

    focus();
    await settled();
    expect(form.sessionProblem.value).toBeNull();
  });

  it("checks when the tab becomes visible, not when it is hidden", async () => {
    const form = await expiredForm();
    answer(signedInAs(OWNER));

    visibility("hidden");
    await settled();
    expect(requestMock).not.toHaveBeenCalled();

    visibility("visible");
    await settled();
    expect(form.sessionProblem.value).toBeNull();
  });

  it("keeps the message when the check gets no answer", async () => {
    const form = await expiredForm();
    answer(OFFLINE);

    focus();
    await settled();

    expect(form.sessionProblem.value).toBe("signedOut");
  });

  it("asks nothing while no message shows", async () => {
    filled(mountForm());

    focus();
    visibility("visible");
    await settled();

    expect(requestMock).not.toHaveBeenCalled();
  });

  it("ignores an older answer that arrives last", async () => {
    const form = await expiredForm();
    let answerFirst!: (value: unknown) => void;
    requestMock.mockReturnValueOnce(
      new Promise((resolve) => (answerFirst = resolve)) as never,
    );
    answer(signedInAs(OTHER));

    focus();
    focus();
    await settled();
    answerFirst(signedInAs(OWNER));
    await settled();

    expect(form.sessionProblem.value).toBe("otherAccount");
  });

  it("stops listening once the form is gone", async () => {
    await expiredForm();
    unmount();

    focus();
    visibility("visible");
    await settled();

    expect(requestMock).not.toHaveBeenCalled();
  });
});

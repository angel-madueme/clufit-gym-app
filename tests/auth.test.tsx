// no database
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthPage, { metadata } from "@/app/auth/page";
import { AuthProviders } from "@/app/auth/providers";
import { AuthScreen, mapSignInErrorResponse, mapSignUpErrorResponse } from "@/app/auth/screen";
import { AuthSocialButtons, navigateToGoogleSignIn, GOOGLE_SIGN_IN_START_PATH } from "@/app/auth/auth-extras";
import alertStyles from "@/app/auth/error-alert.module.css";
import checklistStyles from "@/app/auth/password-checklist.module.css";
import { authCopy } from "@/content/auth-copy";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import layoutStyles from "@/app/auth/auth-layout.module.css";
import fieldStyles from "@/app/auth/auth.module.css";
import inputStyles from "@/app/auth/auth-field.module.css";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const routerPushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPushMock,
    refresh: vi.fn(),
  }),
}));

function setPath(path: string) {
  window.history.replaceState(null, "", path);
}

function setHash(view: string) {
  setPath(`/auth#${view}`);
}

function change(field: HTMLElement, value: string) {
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value } });
}

function expectErrorWithIcon(message: string) {
  const error = screen.getByText(message, { selector: "p span" });
  const row = error.closest("p");
  expect(row).toHaveClass(inputStyles.fieldMessage);
  expect(row?.children).toHaveLength(2);
  expect(row?.firstElementChild).toHaveClass(inputStyles.errorIconSlot);
  expect(row?.firstElementChild?.querySelector("svg")).not.toBeNull();
  expect(row?.lastElementChild).toHaveTextContent(message);
}

function renderAuth() {
  return render(
    <AuthProviders>
      <AuthScreen />
    </AuthProviders>,
  );
}

beforeEach(() => {
  setPath("/auth");
  routerPushMock.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Authentication views", () => {
  it.each([
    ["sign-in", "Welcome back", "Don't have an account? Sign up", "Sign up", "#sign-up"],
    ["sign-up", "Create your account", "Already have an account? Sign in", "Sign in", "#sign-in"],
    ["reset-password", "Reset your password", "Back to sign in", "Back to sign in", "#sign-in"],
  ])("wraps #%s in the fixed blue frame with its appropriate swap line", async (hash, title, swap, link, href) => {
    setHash(hash);
    const { container } = renderAuth();
    const heading = await screen.findByRole("heading", { name: title }, { timeout: 4000 });
    const card = heading.closest(`.${layoutStyles.card}`);
    const frame = container.querySelector(`.${layoutStyles.frame}`);
    expect(card?.parentElement).toBe(frame);
    const line = frame?.querySelector(`.${fieldStyles.swapLine}`);
    if (swap) {
      expect(line).toHaveTextContent(swap);
      expect(line?.previousElementSibling).toBe(card);
      const swapLink = within(line as HTMLElement).getByRole("link", { name: link });
      expect(swapLink).toHaveAttribute("href", href);
      swapLink.focus();
      expect(swapLink).toHaveFocus();
      expect(card?.contains(line ?? null)).toBe(false);
    } else {
      expect(line).toBeNull();
      expect(frame?.children).toHaveLength(1);
    }
  });

  it("shows the approved sign-up supporting line", async () => {
    setHash("sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Create your account" });
    expect(screen.getByText("Link your membership to see your details and get answers anytime.")).toBeVisible();
  });
  it.each([
    ["sign-in", "Sign in"],
    ["sign-up", "Create account"],
    ["reset-password", "Send reset link"],
  ])("uses the shared form action spacing on #%s", async (hash, label) => {
    setHash(hash);
    renderAuth();
    const button = await screen.findByRole("button", { name: label });
    expect(button.parentElement).toHaveClass(fieldStyles.formActions);
    expect(button.parentElement?.parentElement).toHaveClass(fieldStyles.form);
    const previous = button.parentElement?.previousElementSibling;
    if (hash === "sign-up") {
      expect(previous).toHaveClass(fieldStyles.consent);
      expect(previous?.previousElementSibling).toHaveClass(inputStyles.fieldGroup);
    } else expect(previous).toHaveClass(inputStyles.fieldGroup);
  });

  it("defines one responsive-independent action gap without extra submit margins", () => {
    const css = readFileSync(resolve("src/app/auth/auth.module.css"), "utf8");
    const form = css.match(/\.form\s*\{([^}]*)\}/)?.[1];
    const actions = css.match(/\.formActions\s*\{([^}]*)\}/)?.[1];
    const submit = css.match(/\.submitButton\s*\{([^}]*)\}/)?.[1];
    expect(form).toContain("gap: var(--space-20)");
    expect(actions).toContain("gap: var(--space-16)");
    expect(actions).toContain("margin-block-start: calc(var(--space-32) - var(--space-20))");
    expect(submit).not.toMatch(/margin/);
    expect(css.slice(css.indexOf("@media"))).not.toContain(".formActions");
  });
  it.each([
    ["sign-up", "Create your account"],
    ["reset-password", "Reset your password"],
  ])("never displays sign-in while hydrating a direct #%s link", async (hash, title) => {
    vi.useFakeTimers();
    setHash(hash);
    const container = document.createElement("div");
    container.innerHTML = renderToString(
      <AuthProviders>
        <AuthScreen />
      </AuthProviders>,
    );
    document.body.append(container);
    // Load the actual pending rule because jsdom does not apply imported CSS modules.
    const style = document.createElement("style");
    style.textContent = readFileSync(resolve("src/app/auth/auth-layout.module.css"), "utf8")
      .replace(/\.pending/g, `.${layoutStyles.pending}`);
    document.head.append(style);
    const initialHeading = container.querySelector("h1");
    const recoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      expect(initialHeading).not.toBeVisible();
      expect(container.querySelector("section")).toHaveAttribute("inert");
      root = hydrateRoot(
        container,
        <AuthProviders>
          <AuthScreen />
        </AuthProviders>,
        { onRecoverableError: recoverableError },
      );
      await act(async () => {});
      expect(initialHeading).not.toBeVisible();
      await act(async () => vi.runOnlyPendingTimers());
      expect(container.querySelector("h1")).toHaveTextContent(title);
      expect(container.querySelector("h1")).toBeVisible();
      expect(container.querySelector("h1")).toHaveFocus();
      expect(recoverableError).not.toHaveBeenCalled();
    } finally {
      await act(async () => root?.unmount());
      container.remove();
      style.remove();
    }
  });

  it("defaults to sign-in and resolves every supported hash", async () => {
    const { unmount } = renderAuth();
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeTruthy();
    await waitFor(() => expect(window.location.hash).toBe("#sign-in"));
    unmount();

    for (const [hash, title] of [
      ["sign-in", "Welcome back"],
      ["sign-up", "Create your account"],
      ["reset-password", "Reset your password"],
    ]) {
      setHash(hash);
      const view = renderAuth();
      expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
      view.unmount();
    }

    for (const legacyOrUnknownHash of ["unknown-view", "verify-email"]) {
      setHash(legacyOrUnknownHash);
      const view = renderAuth();
      expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeTruthy();
      await waitFor(() => expect(window.location.hash).toBe("#sign-in"));
      view.unmount();
    }
  });

  it("updates the view when the browser hash changes", async () => {
    renderAuth();
    await screen.findByRole("heading", { name: "Welcome back" });
    setHash("sign-up");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Create your account" })).toHaveFocus();
  });

  it("reuses the Clufit wordmark as the link back to the marketing page", async () => {
    renderAuth();
    const wordmark = await screen.findByRole("link", { name: "Clufit" });
    expect(wordmark).toHaveAttribute("href", "/");
  });

  it("sets noindex metadata for the auth route", () => {
    expect(metadata.title).toBe("Sign in");
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(AuthPage).toBeTypeOf("function");
  });

  it("shows visible labels and placeholders for every field", async () => {
    renderAuth();
    await screen.findByRole("heading", { name: "Welcome back" });
    expect(await screen.findByLabelText("Email")).toHaveAttribute("placeholder", "Enter your email address");
    expect(screen.getByLabelText("Password")).toHaveAttribute("placeholder", "Enter your password");

    setHash("sign-up");
    fireEvent(window, new HashChangeEvent("hashchange"));
    await screen.findByRole("heading", { name: "Create your account" });
    for (const [label, placeholder] of [
      ["Full name", "Enter your full name"],
      ["Email", "Enter your email address"],
      ["Member number", "Enter your 6-digit number"],
      ["Password", "Create a password"],
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute("placeholder", placeholder);
    }
    expect(screen.getByText("Your gym will provide this.")).toBeTruthy();

    setHash("reset-password");
    fireEvent(window, new HashChangeEvent("hashchange"));
    await screen.findByRole("heading", { name: "Reset your password" });
    expect(screen.getByLabelText("Email")).toHaveAttribute("placeholder", "Enter your email address");
  });

  it("validates email as the member types and requires both sign-in fields", async () => {
    renderAuth();
    const submit = await screen.findByRole("button", { name: "Sign in" });
    const email = screen.getByLabelText("Email");
    const password = screen.getByLabelText("Password");
    expect(submit).toBeDisabled();

    fireEvent.blur(email);
    expectErrorWithIcon(authCopy.errors.emailRequired);
    change(email, "member@");
    expectErrorWithIcon(authCopy.errors.emailInvalid);
    change(email, "member@example.com");
    expect(screen.queryByText(authCopy.errors.emailInvalid)).toBeNull();
    fireEvent.blur(password);
    expectErrorWithIcon(authCopy.errors.passwordRequired);
    change(password, "password");
    expect(submit).toBeEnabled();
    expect(email).toHaveAttribute("autocomplete", "email");
    expect(password).toHaveAttribute("autocomplete", "current-password");
  });

  it.each([
    ["Full name", "fullName", authCopy.errors.fullName, "Amy Ma"],
    ["Email", "email", authCopy.errors.emailRequired, "amy@example.com"],
    ["Member number", "memberNumber", authCopy.errors.memberNumber, "123456"],
    ["Password", "password", authCopy.errors.passwordRequired, "StrongPass8!"],
  ])("keeps the %s error live region mounted before, during and after validation", async (label, name, message, validValue) => {
    setHash("sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Create your account" });
    const input = screen.getByLabelText(label);
    const errorId = `${name}-error`;
    const announcementId = `${name}-announcement`;
    const region = document.getElementById(announcementId);
    expect(region).not.toBeNull();
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toBeEmptyDOMElement();

    fireEvent.blur(input);
    expect(document.getElementById(announcementId)).toBe(region);
    expect(region).toHaveTextContent(message);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(errorId);
    expectErrorWithIcon(message);

    change(input, validValue);
    fireEvent.blur(input);
    expect(document.getElementById(announcementId)).toBe(region);
    expect(region).toBeEmptyDOMElement();
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(input.getAttribute("aria-describedby")?.split(" ") ?? []).not.toContain(errorId);
  });

  it("validates sign-up fields and leaves submit disabled until every value is valid", async () => {
    setHash("sign-up");
    renderAuth();
    const submit = await screen.findByRole("button", { name: "Create account" });
    const name = screen.getByLabelText("Full name");
    const email = screen.getByLabelText("Email");
    const memberNumber = screen.getByLabelText("Member number");
    const password = screen.getByLabelText("Password");
    expect(submit).toBeDisabled();

    fireEvent.blur(name);
    expectErrorWithIcon(authCopy.errors.fullName);
    change(name, "Amy");
    fireEvent.blur(name);
    expectErrorWithIcon(authCopy.errors.fullName);
    change(name, "Amy Ma");
    change(email, "amy@example.com");
    fireEvent.blur(memberNumber);
    expectErrorWithIcon(authCopy.errors.memberNumber);
    change(memberNumber, "12x34567890");
    expect(memberNumber).toHaveValue("123456");
    expect(memberNumber).toHaveAttribute("maxlength", "6");
    expect(memberNumber).toHaveAttribute("inputmode", "numeric");

    expect(screen.queryByText(/use at least 8 characters with a letter and a number/i)).toBeNull();
    expect(screen.getByText(authCopy.passwordChecklist.heading)).toBeVisible();
    expect(password.getAttribute("aria-describedby")?.split(" ")).toContain(
      "password-checklist",
    );

    const checklistItems = within(
      document.getElementById("password-checklist")!,
    ).getAllByRole("listitem");
    expect(checklistItems).toHaveLength(5);
    for (const item of checklistItems) {
      expect(item).toHaveClass(checklistStyles.itemNeutral);
    }

    change(password, "abc");
    expect(checklistItems[2]).toHaveClass(checklistStyles.itemMet);
    expect(checklistItems[0]).toHaveClass(checklistStyles.itemNeutral);

    fireEvent.blur(password);
    expectErrorWithIcon(authCopy.errors.passwordRequired);
    expect(checklistItems[0]).toHaveClass(checklistStyles.itemError);

    change(password, "StrongPass8");
    expect(checklistItems[0]).toHaveClass(checklistStyles.itemMet);
    expect(checklistItems[1]).toHaveClass(checklistStyles.itemMet);
    expect(checklistItems[2]).toHaveClass(checklistStyles.itemMet);
    expect(checklistItems[3]).toHaveClass(checklistStyles.itemMet);
    expect(checklistItems[4]).toHaveClass(checklistStyles.itemError);
    expect(submit).toBeDisabled();

    change(password, "StrongPass8!");
    for (const item of checklistItems) {
      expect(item).toHaveClass(checklistStyles.itemMet);
    }
    expect(submit).toBeEnabled();
    expect(name).toHaveAttribute("autocomplete", "name");
    expect(password).toHaveAttribute("autocomplete", "new-password");
  });

  it("wires the sign-in form with error states, loading state, and /home navigation on success", async () => {
    expect(
      mapSignInErrorResponse(401, { code: "INVALID_CREDENTIALS" }),
    ).toBe(authCopy.errors.invalidCredentials);
    expect(mapSignInErrorResponse(429, { code: "RATE_LIMITED" })).toBe(
      authCopy.errors.rateLimited,
    );
    expect(mapSignInErrorResponse(500, { code: "INTERNAL_ERROR" })).toBe(
      authCopy.errors.generic,
    );

    let resolvePending!: (response: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolvePending = resolve;
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pendingPromise)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "RATE_LIMITED",
            error: authCopy.errors.rateLimited,
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response("Server error", { status: 500 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    setHash("sign-in");
    renderAuth();
    await screen.findByRole("heading", { name: "Welcome back" });

    change(screen.getByLabelText("Email"), "amy@example.com");
    change(screen.getByLabelText("Password"), "weak");

    const submit = screen.getByRole("button", { name: "Sign in" });
    fireEvent.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(submit).toHaveAttribute("aria-busy", "true");

    resolvePending(
      new Response(
        JSON.stringify({
          code: "INVALID_CREDENTIALS",
          error: authCopy.errors.invalidCredentials,
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(authCopy.errors.invalidCredentials);
    expect(alert.closest("form")?.firstElementChild).toBe(alert);

    vi.useFakeTimers();
    await act(async () => { fireEvent.click(submit); await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.rateLimited);
    expect(submit).toBeDisabled();
    const requests = fetchMock.mock.calls.length;
    fireEvent.submit(submit.closest("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(requests);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(submit).toBeEnabled();
    vi.useRealTimers();

    fireEvent.click(submit);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        authCopy.errors.generic,
      ),
    );

    fireEvent.click(submit);
    await waitFor(() => expect(routerPushMock).toHaveBeenCalledWith("/home"));
  });

  it("hides the password checklist on sign-in and accepts a weak stored sign-in password", async () => {
    setHash("sign-in");
    renderAuth();
    await screen.findByRole("heading", { name: "Welcome back" });
    expect(screen.queryByText(authCopy.passwordChecklist.heading)).toBeNull();

    change(screen.getByLabelText("Email"), "member@example.com");
    change(screen.getByLabelText("Password"), "weak");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("shows consent links that open the legal views in a new tab", async () => {
    setHash("sign-up");
    renderAuth();
    await screen.findByRole("button", { name: "Create account" });
    const privacy = screen.getByRole("link", { name: "Privacy Policy" });
    const terms = screen.getByRole("link", { name: "Terms of Service" });
    expect(privacy).toHaveAttribute("href", "/#privacy-policy");
    expect(privacy).toHaveAttribute("target", "_blank");
    expect(privacy).toHaveAttribute("rel", "noopener");
    expect(terms).toHaveAttribute("href", "/#terms-of-service");
    expect(terms).toHaveAttribute("target", "_blank");
    expect(terms).toHaveAttribute("rel", "noopener");
  });

  it("navigates to /home after a valid create account submission", async () => {
    setHash("sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Create your account" });
    change(screen.getByLabelText("Full name"), "Amy Ma");
    change(screen.getByLabelText("Email"), "amy@example.com");
    change(screen.getByLabelText("Member number"), "123456");
    change(screen.getByLabelText("Password"), "StrongPass8!");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(routerPushMock).toHaveBeenCalledWith("/home"));
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/auth/sign-up",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("maps error codes cleanly, shows breached password below checklist, puts form errors above Full name, and scrolls only when clipped", async () => {
    expect(mapSignUpErrorResponse(400, { code: "REFUSAL" })).toEqual({
      target: "form",
      message: authCopy.errors.signUpRefusal,
    });
    expect(mapSignUpErrorResponse(400, { code: "BREACHED_PASSWORD" })).toEqual({
      target: "password",
      message: authCopy.errors.breachedPassword,
    });
    expect(mapSignUpErrorResponse(429, { code: "RATE_LIMITED" })).toEqual({
      target: "form",
      message: authCopy.errors.rateLimited,
    });
    expect(mapSignUpErrorResponse(403, { code: "FORBIDDEN" })).toEqual({
      target: "form",
      message: authCopy.errors.generic,
    });
    expect(mapSignUpErrorResponse(500, { code: "INTERNAL_ERROR" })).toEqual({
      target: "form",
      message: authCopy.errors.generic,
    });

    let resolvePending!: (value: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolvePending = resolve;
    });

    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pendingPromise)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "BREACHED_PASSWORD",
            error: authCopy.errors.breachedPassword,
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "RATE_LIMITED",
            error: authCopy.errors.rateLimited,
          }),
          {
            status: 429,
            headers: { "Content-Type": "application/json", "Retry-After": "60" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "FORBIDDEN",
            error: "Forbidden",
          }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response("Internal Server Error", { status: 500 }),
      )
      .mockRejectedValueOnce(new Error("Network down"));
    vi.stubGlobal("fetch", fetchMock);

    // Mock viewport & off-screen rect for initial error so scrollIntoView runs smoothly once.
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.id === "sign-up-form-error") {
          return {
            top: -40,
            left: 0,
            bottom: 8,
            right: 320,
            width: 320,
            height: 48,
            x: 0,
            y: -40,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return {
          top: 0,
          left: 0,
          bottom: 0,
          right: 0,
          width: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect;
      });

    setHash("sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Create your account" });
    change(screen.getByLabelText("Full name"), "Amy Ma");
    change(screen.getByLabelText("Email"), "amy@example.com");
    change(screen.getByLabelText("Member number"), "123456");
    change(screen.getByLabelText("Password"), "StrongPass8!");

    const submit = screen.getByRole("button", { name: "Create account" });
    submit.focus();
    fireEvent.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(submit).toHaveAttribute("aria-busy", "true");

    resolvePending(
      new Response(
        JSON.stringify({
          code: "REFUSAL",
          error: authCopy.errors.signUpRefusal,
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(authCopy.errors.signUpRefusal);
    expect(alert).toHaveClass(alertStyles.alert);
    expect(alert.firstElementChild?.querySelector("svg")).not.toBeNull();
    expect(submit).toHaveFocus();
    expect(scrollSpy).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "nearest",
    });

    // Confirm alert container sits directly above the Full name field group inside the form.
    const form = alert.closest("form")!;
    expect(form.firstElementChild).toBe(alert);
    const fullNameGroup = screen.getByLabelText("Full name").closest("div")?.parentElement;
    expect(alert.nextElementSibling).toBe(fullNameGroup);

    // Next: already visible -> should NOT scroll again.
    rectSpy.mockImplementation(function (this: HTMLElement) {
      if (this.id === "sign-up-form-error") {
        return {
          top: 40,
          left: 16,
          bottom: 96,
          right: 340,
          width: 324,
          height: 56,
          x: 16,
          y: 40,
          toJSON: () => ({}),
        } as DOMRect;
      }
      return {
        top: 0,
        left: 0,
        bottom: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    });
    scrollSpy.mockClear();

    // Breached password sits in the top form error container above Full name,
    // removes the field-level copy, marks the password input invalid + describedby,
    // moves focus to the password input, and disables Create account until password changes.
    fireEvent.click(submit);
    const breachedAlert = await screen.findByRole("alert");
    expect(breachedAlert.id).toBe("sign-up-form-error");
    expect(breachedAlert).toHaveTextContent(authCopy.errors.breachedPassword);
    const fullNameInput = screen.getByLabelText("Full name");
    expect(
      breachedAlert.compareDocumentPosition(fullNameInput) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(document.getElementById("password-error")).toBeEmptyDOMElement();

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("aria-invalid", "true");
    expect(passwordInput.getAttribute("aria-describedby")).toContain(
      "sign-up-form-error",
    );
    expect(passwordInput.parentElement?.className).toContain("inputError");
    expect(passwordInput).toHaveFocus();
    expect(submit).toBeDisabled();

    // Editing the password clears the error and re-enables Create account.
    change(passwordInput, "ValidPass2!");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submit).toBeEnabled();

    // 429 keeps the server error visible and blocks retries for Retry-After.
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(submit); await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.rateLimited);
    expect(submit).toBeDisabled();
    expect(scrollSpy).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(submit).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(submit).toBeEnabled();
    vi.useRealTimers();

    // 403 -> generic error (never refusal), button stays enabled.
    fireEvent.click(submit);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.generic),
    );
    expect(submit).toBeEnabled();

    // 500 -> generic error, button stays enabled.
    fireEvent.click(submit);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.generic),
    );
    expect(submit).toBeEnabled();

    // Network failure -> generic error, button stays enabled.
    fireEvent.click(submit);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.generic),
    );
    expect(submit).toBeEnabled();
  });

  it("scrolls the error alert instantly when prefers-reduced-motion matches", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" || query === "(min-width: 768px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.id === "sign-up-form-error") {
          return {
            top: -20,
            left: 0,
            bottom: 20,
            right: 300,
            width: 300,
            height: 40,
            x: 0,
            y: -20,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return {
          top: 0,
          left: 0,
          bottom: 0,
          right: 0,
          width: 0,
          height: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect;
      },
    );

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ code: "INTERNAL_ERROR" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    try {
      setHash("sign-up");
      renderAuth();
      await screen.findByRole("heading", { name: "Create your account" });
      change(screen.getByLabelText("Full name"), "Amy Ma");
      change(screen.getByLabelText("Email"), "amy@example.com");
      change(screen.getByLabelText("Member number"), "123456");
      change(screen.getByLabelText("Password"), "StrongPass8!");
      fireEvent.click(screen.getByRole("button", { name: "Create account" }));

      await screen.findByRole("alert");
      expect(scrollSpy).toHaveBeenCalledWith({
        behavior: "instant",
        block: "nearest",
      });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("shows visible Google and Apple labels with their existing accessible names and stacks them vertically on mobile", async () => {
    renderAuth();
    const google = await screen.findByRole("button", { name: "Continue with Google" });
    const apple = screen.getByRole("button", { name: "Continue with Apple" });
    expect(google).toHaveTextContent("Google");
    expect(apple).toHaveTextContent("Apple");
    expect(
      google.compareDocumentPosition(apple) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /facebook/i })).toBeNull();
    expect(screen.getByText("Or continue with")).toBeTruthy();

    const authCss = readFileSync(resolve("src/app/auth/auth.module.css"), "utf8");
    expect(authCss).toMatch(
      /\.socialButtons\s*\{[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--space-12\);/s,
    );
    expect(authCss).toMatch(
      /\.socialButton\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*var\(--sizing-target-minimum-preferred\);/s,
    );
    expect(authCss).toMatch(
      /@media\s*\(min-width:\s*768px\)\s*\{[\s\S]*\.socialButtons\s*\{[^}]*flex-direction:\s*row;[\s\S]*\.socialButton\s*\{[^}]*flex:\s*var\(--layout-flex-equal\);[^}]*width:\s*auto;/s,
    );
  });

  it("navigates through Google start once and leaves Apple as a no-op", async () => {
    const navigate = vi.fn();
    navigateToGoogleSignIn(navigate);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(GOOGLE_SIGN_IN_START_PATH);

    const click = vi.fn();
    render(<AuthSocialButtons onGoogleClick={click} />);
    const google = await screen.findByRole("button", { name: "Continue with Google" });
    fireEvent.click(google);
    fireEvent.click(google);
    expect(click).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Apple" }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("shows and removes the Google callback error query parameter", async () => {
    setPath("/auth?google=error#sign-in");
    renderAuth();
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.googleFailed);
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#sign-in");
  });

  it("renders Google member completion and submits only the member number", async () => {
    setHash("complete-sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Find your membership" });
    expect(screen.getByText("Enter your 6-digit member number to link your membership to your Google account.")).toBeInTheDocument();
    expect(screen.getByLabelText("Member number")).toHaveAttribute("placeholder", "Enter your 6-digit number");
    expect(screen.getByText("Your gym will provide this.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/#privacy-policy");
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "/#terms-of-service");
    change(screen.getByLabelText("Member number"), "123456");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/auth/google/complete", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ memberNumber: "123456" }),
    })));
    expect(routerPushMock).toHaveBeenCalledWith("/home");
  });

  it("shows the member refusal and returns focus to its field", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code: "REFUSAL" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    })));
    setHash("complete-sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Find your membership" });
    const memberNumber = screen.getByLabelText("Member number");
    change(memberNumber, "123456");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.signUpRefusal);
    await waitFor(() => expect(memberNumber).toHaveFocus());
  });

  it("honors Retry-After on Google member completion", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code: "RATE_LIMITED" }), {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "30" },
    })));
    setHash("complete-sign-up");
    renderAuth();
    await screen.findByRole("heading", { name: "Find your membership" });
    change(screen.getByLabelText("Member number"), "123456");
    const button = screen.getByRole("button", { name: "Continue" });
    fireEvent.click(button);
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).toHaveTextContent(authCopy.errors.rateLimited);
    await waitFor(() => expect(button).toBeDisabled());
  });

  it("carries sign-in email into #reset-password, keeps form visible on confirmation, and links back to sign-in", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAuth();
    const signInEmail = await screen.findByLabelText("Email");
    change(signInEmail, "member@example.com");
    fireEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
    window.history.replaceState(null, "", "/auth#reset-password");
    fireEvent(window, new HashChangeEvent("hashchange"));

    await screen.findByRole("heading", { name: "Reset your password" });
    expect(window.location.search).toBe("");
    const resetEmailInput = screen.getByLabelText("Email") as HTMLInputElement;
    expect(resetEmailInput.value).toBe("member@example.com");

    const submit = screen.getByRole("button", { name: "Send reset link" });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    expect(await screen.findByRole("status")).toHaveTextContent(
      authCopy.resetPassword.confirmation,
    );
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute(
      "href",
      "#sign-in",
    );
  });

  it("handles #set-password: strips token from URL, renders expired state when invalid, and saves password with snackbar on success", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === "/api/auth/check-reset-token") {
        return new Response(JSON.stringify({ valid: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    window.history.replaceState(null, "", "/auth?token=expired-tok#set-password");
    render(
      <AuthProviders>
        <AuthScreen />
      </AuthProviders>,
    );

    await screen.findByRole("heading", { name: authCopy.setPassword.title });
    expect(window.location.search).toBe("");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      authCopy.errors.invalidResetToken,
    );
    expect(screen.queryByLabelText(authCopy.setPassword.passwordLabel)).toBeNull();
    const requestNewLink = screen.getByRole("link", {
      name: authCopy.setPassword.requestNewLink,
    });
    expect(requestNewLink).toHaveAttribute("href", "#reset-password");
    expect(requestNewLink.className).toContain("secondaryButton");
    expect(requestNewLink.parentElement).toHaveClass(fieldStyles.formActions);
    expect(requestNewLink.parentElement?.parentElement).toHaveClass(fieldStyles.form);
    expect(requestNewLink.parentElement?.previousElementSibling).toHaveAttribute("role", "alert");

    const authCss = readFileSync(resolve("src/app/auth/auth.module.css"), "utf8");
    expect(authCss).toMatch(
      /\.secondaryButton\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*var\(--sizing-target-minimum-preferred\);[^}]*border:\s*var\(--border-width-thin\)\s+solid\s+var\(--color-border-control\);[^}]*border-radius:\s*var\(--radius-sm\);[^}]*color:\s*var\(--color-primary\);/s,
    );

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/auth/check-reset-token") {
        return new Response(JSON.stringify({ valid: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/auth/reset-password") {
        return new Response(
          JSON.stringify({
            code: "BREACHED_PASSWORD",
            error: authCopy.errors.breachedPassword,
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    window.history.replaceState(null, "", "/auth?token=valid-tok#set-password");
    fireEvent(window, new HashChangeEvent("hashchange"));

    const passwordInput = await screen.findByLabelText(
      authCopy.setPassword.passwordLabel,
    );
    expect(window.location.search).toBe("");

    const saveButton = screen.getByRole("button", {
      name: authCopy.setPassword.submit,
    });
    expect(saveButton.parentElement).toHaveClass(fieldStyles.formActions);
    expect(saveButton.parentElement?.parentElement).toHaveClass(fieldStyles.form);
    expect(saveButton.parentElement?.previousElementSibling?.querySelector('[id="set-password-checklist"]')).not.toBeNull();
    expect(saveButton).toBeDisabled();

    change(passwordInput, "ValidPass1!");
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    // Leaked password error shows at top of #set-password form above New password,
    // moves focus to New password, removes field-level message, and disables Save password.
    const breachedAlert = await screen.findByRole("alert");
    expect(breachedAlert.id).toBe("set-password-form-error");
    expect(breachedAlert).toHaveTextContent(authCopy.errors.breachedPassword);
    expect(
      breachedAlert.compareDocumentPosition(passwordInput) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(document.getElementById("password-error")).toBeEmptyDOMElement();
    expect(passwordInput).toHaveAttribute("aria-invalid", "true");
    expect(passwordInput.getAttribute("aria-describedby")).toContain(
      "set-password-form-error",
    );
    expect(passwordInput.parentElement?.className).toContain("inputError");
    expect(passwordInput).toHaveFocus();
    expect(saveButton).toBeDisabled();

    // Editing the password clears the error and re-enables Save password.
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    change(passwordInput, "ValidPass2!");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    await screen.findByRole("heading", { name: authCopy.signIn.title });
    expect(await screen.findByRole("status")).toHaveTextContent(
      authCopy.snackbar.passwordResetSuccess,
    );
  });

  it("provides password visibility controls with pressed state", async () => {
    renderAuth();
    const show = await screen.findByRole("button", { name: "Show password" });
    expect(show).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(show);
    expect(screen.getByRole("button", { name: "Show password" })).toHaveAttribute("aria-pressed", "true");
  });
});


it("signs up without a phone field or payload and keeps consent before Create account", async () => {
  setHash("sign-up");renderAuth();
  await screen.findByRole("heading",{name:authCopy.signUp.title});
  expect(screen.queryByLabelText("Phone number")).toBeNull();
  change(screen.getByLabelText("Full name"),"Test Member");
  change(screen.getByLabelText("Email"),"test@example.test");
  change(screen.getByLabelText("Member number"),"100001");
  change(screen.getByLabelText("Password"),"StrongPassword1!");
  const submit=screen.getByRole("button",{name:"Create account"});
  const consent=screen.getByText(/By continuing/);
  expect(consent.compareDocumentPosition(submit)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(submit).toBeEnabled();
  fireEvent.click(submit);
  await waitFor(()=>expect(globalThis.fetch).toHaveBeenCalled());
  const payload=JSON.parse(String(vi.mocked(globalThis.fetch).mock.calls.at(-1)?.[1]?.body));
  expect(Object.keys(payload).sort()).toEqual(["email","fullName","memberNumber","password"]);
});

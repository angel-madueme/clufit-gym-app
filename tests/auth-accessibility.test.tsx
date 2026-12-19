// no database
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AuthProviders } from "@/app/auth/providers";
import { AuthScreen } from "@/app/auth/screen";
import { metadata } from "@/app/auth/page";
import { authCopy } from "@/content/auth-copy";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const views = [
  ["sign-in", "Welcome back"],
  ["sign-up", "Create your account"],
  ["reset-password", "Reset your password"],
  ["complete-sign-up", "Find your membership"],
] as const;

beforeEach(() => {
  // Use the root language declaration and route title for document-level axe rules.
  const layout = readFileSync(resolve("src/app/layout.tsx"), "utf8");
  const language = layout.match(/<html\s+lang="([^"]+)"/)?.[1];
  expect(language).toBe("en");
  document.documentElement.lang = language!;
  document.title = `${metadata.title} | Clufit`;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openView(hash: string, title: string) {
  window.history.replaceState(null, "", `/auth#${hash}`);
  render(
    <AuthProviders>
      <AuthScreen />
    </AuthProviders>,
  );
  const heading = await screen.findByRole("heading", { name: title, level: 1 }, { timeout: 4000 });
  await waitFor(() => expect(heading).toHaveFocus());
  return heading;
}

describe("Auth accessibility readiness", () => {
  it.each(views)("focuses the single #%s heading on direct load and hash navigation", async (hash, title) => {
    const heading = await openView(hash, title);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute("tabindex", "-1");
    const next = views[(views.findIndex(([candidate]) => candidate === hash) + 1) % views.length];
    window.history.replaceState(null, "", `/auth#${next[0]}`);
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => expect(screen.getByRole("heading", { name: next[1] })).toHaveFocus());
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("updates email errors immediately but announces only on blur, not keystrokes", async () => {
    await openView("sign-up", "Create your account");
    const email = screen.getByLabelText("Email");
    const region = document.getElementById("email-announcement");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toBeEmptyDOMElement();
    fireEvent.focus(email);
    for (const value of ["a", "a@", "a@example"]) {
      fireEvent.change(email, { target: { value } });
      expect(document.getElementById("email-error")).toHaveTextContent(authCopy.errors.emailInvalid);
      expect(region).toBeEmptyDOMElement();
    }
    fireEvent.blur(email);
    expect(region).toHaveTextContent(authCopy.errors.emailInvalid);
    fireEvent.focus(email);
    expect(region).toBeEmptyDOMElement();
    fireEvent.change(email, { target: { value: "amy@example.com" } });
    fireEvent.blur(email);
    expect(document.getElementById("email-announcement")).toBe(region);
    expect(region).toBeEmptyDOMElement();
  });

  it("describes consent links as opening in a new tab", async () => {
    await openView("sign-up", "Create your account");
    for (const name of ["Privacy Policy", "Terms of Service"]) {
      expect(screen.getByRole("link", { name })).toHaveAccessibleDescription("Opens in a new tab.");
    }
  });

  it.each(views)("preserves native control order and focusability in #%s", async (hash, title) => {
    await openView(hash, title);
    const controls = Array.from(document.querySelectorAll<HTMLElement>("a[href], input, button"));
    const order = {
      "sign-in": ["Clufit", "Email", "Forgot password?", "Password", "Show password", "Sign in", "Continue with Google", "Continue with Apple", "Sign up"],
      "sign-up": ["Clufit", "Full name", "Email", "Member number", "Password", "Show password", "Privacy Policy", "Terms of Service", "Create account", "Continue with Google", "Continue with Apple", "Sign in"],
      "reset-password": ["Clufit", "Email", "Send reset link", "Back to sign in"],
      "complete-sign-up": ["Clufit", "Member number", "Continue", "Privacy Policy", "Terms of Service", "Back to sign in"],
    };
    expect(controls).toHaveLength(order[hash].length);
    controls.forEach((control, index) => expect(control).toHaveAccessibleName(order[hash][index]));
    expect(controls.every((control) => !control.hasAttribute("tabindex"))).toBe(true);
    for (const control of controls) {
      if (control.matches(":disabled")) continue;
      act(() => control.focus());
      expect(control).toHaveFocus();
    }
    expect(controls[0]).toHaveAccessibleName("Clufit");
  });

  describe.each(views)("axe checks #%s", (hash, title) => {
    it.each(["rest", "required errors", "invalid errors"])("has no detectable violations with %s", async (state) => {
      await openView(hash, title);
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input"));
      if (state !== "rest") {
        for (const input of inputs) {
          // Sign-in deliberately accepts any nonempty password; it can only have a required error.
          if (state === "invalid errors" && !(hash === "sign-in" && input.id === "password")) {
            fireEvent.change(input, { target: { value: "x" } });
          }
          fireEvent.blur(input);
          expect(input).toHaveAttribute("aria-invalid", "true");
          const descriptions = input.getAttribute("aria-describedby")!.split(" ");
          expect(descriptions).toContain(`${input.id}-error`);
          for (const id of descriptions) expect(document.getElementById(id)).not.toBeNull();
        }
      }
      for (const input of inputs) {
        expect(input).toHaveAccessibleName();
        expect(document.querySelector(`label[for="${input.id}"]`)).toBeVisible();
      }
      for (const icon of document.querySelectorAll("section svg, section img")) {
        expect(icon.closest('[aria-hidden="true"]')).not.toBeNull();
      }
      const { violations } = await axe.run(document, {
        // jsdom has no visual layout; contrast needs a browser/manual check.
        rules: { "color-contrast": { enabled: false } },
      });
      expect(violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    });
  });

  it("announces the password checklist only on blur and failed submit, and passes axe for form alert and breached password states", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              code: "REFUSAL",
              error: authCopy.errors.signUpRefusal,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              code: "BREACHED_PASSWORD",
              error: authCopy.errors.breachedPassword,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          ),
        ),
    );

    await openView("sign-up", "Create your account");
    const password = screen.getByLabelText("Password");
    const checklistAnnouncement = document.getElementById(
      "password-checklist-announcement",
    );
    expect(checklistAnnouncement).toHaveAttribute("aria-live", "polite");
    expect(checklistAnnouncement).toHaveAttribute("aria-atomic", "true");
    expect(checklistAnnouncement).toBeEmptyDOMElement();

    fireEvent.focus(password);
    fireEvent.change(password, { target: { value: "abc" } });
    expect(checklistAnnouncement).toBeEmptyDOMElement();

    fireEvent.blur(password);
    expect(checklistAnnouncement).toHaveTextContent(
      authCopy.passwordChecklist.heading,
    );
    expect(checklistAnnouncement).toHaveTextContent(
      `${authCopy.passwordChecklist.metPrefix} ${authCopy.passwordChecklist.items.lowercase}`,
    );
    expect(checklistAnnouncement).toHaveTextContent(
      `${authCopy.passwordChecklist.unmetPrefix} ${authCopy.passwordChecklist.items.symbol}`,
    );

    fireEvent.focus(password);
    expect(checklistAnnouncement).toBeEmptyDOMElement();

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Amy Ma" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "amy@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Member number"), {
      target: { value: "123456" },
    });
    fireEvent.change(password, {
      target: { value: "StrongPass8!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    const formError = await screen.findByRole("alert");
    expect(formError).toHaveTextContent(authCopy.errors.signUpRefusal);
    for (const icon of document.querySelectorAll("section svg, section img")) {
      expect(icon.closest('[aria-hidden="true"]')).not.toBeNull();
    }

    const alertScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(
      alertScan.violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        targets: nodes.map(({ target }) => target),
      })),
    ).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() =>
      expect(document.getElementById("sign-up-form-error")).toHaveTextContent(
        authCopy.errors.breachedPassword,
      ),
    );
    expect(document.getElementById("password-error")).toBeEmptyDOMElement();

    const breachedScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(
      breachedScan.violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        targets: nodes.map(({ target }) => target),
      })),
    ).toEqual([]);
  });

  it("passes axe checks when the sign-in form shows INVALID_CREDENTIALS alert", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: "INVALID_CREDENTIALS",
            error: authCopy.errors.invalidCredentials,
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await openView("sign-in", "Welcome back");
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "amy@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(authCopy.errors.invalidCredentials);

    const signInErrorScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(signInErrorScan.violations).toEqual([]);
  });

  it("passes axe checks on #set-password valid, leaked-password, and expired states", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === "/api/auth/reset-password") {
        return new Response(
          JSON.stringify({
            code: "BREACHED_PASSWORD",
            error: authCopy.errors.breachedPassword,
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ valid: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    window.history.replaceState(null, "", "/auth?token=valid-tok#set-password");
    render(
      <AuthProviders>
        <AuthScreen />
      </AuthProviders>,
    );

    const newPasswordInput = await screen.findByLabelText(
      authCopy.setPassword.passwordLabel,
    );
    const validScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(validScan.violations).toEqual([]);

    fireEvent.change(newPasswordInput, { target: { value: "ValidPass1!" } });
    fireEvent.click(
      screen.getByRole("button", { name: authCopy.setPassword.submit }),
    );
    await waitFor(() =>
      expect(document.getElementById("set-password-form-error")).toHaveTextContent(
        authCopy.errors.breachedPassword,
      ),
    );
    const breachedScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(breachedScan.violations).toEqual([]);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ valid: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    window.history.replaceState(null, "", "/auth?token=expired-tok#set-password");
    fireEvent(window, new HashChangeEvent("hashchange"));

    await screen.findByRole("alert");
    const expiredScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(expiredScan.violations).toEqual([]);
  });
});

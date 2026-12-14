// no database
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AuthScreen } from "@/app/auth/screen";
import { metadata } from "@/app/auth/page";
import { authCopy } from "@/content/auth-copy";

const views = [
  ["sign-in", "Welcome back"],
  ["sign-up", "Create your account"],
  ["verify-email", "Check your email"],
  ["reset-password", "Reset your password"],
] as const;

beforeEach(() => {
  // Use the root language declaration and route title for document-level axe rules.
  const layout = readFileSync(resolve("src/app/layout.tsx"), "utf8");
  const language = layout.match(/<html\s+lang="([^"]+)"/)?.[1];
  expect(language).toBe("en");
  document.documentElement.lang = language!;
  document.title = `${metadata.title} | Clufit`;
});

async function openView(hash: string, title: string) {
  window.history.replaceState(null, "", `/auth#${hash}`);
  render(<AuthScreen />);
  const heading = await screen.findByRole("heading", { name: title, level: 1 });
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
      "sign-up": ["Clufit", "Full name", "Email", "Phone number", "Member number", "Password", "Show password", "Create account", "Privacy Policy", "Terms of Service", "Continue with Google", "Continue with Apple", "Sign in"],
      "verify-email": ["Clufit", "Verification code", "Verify", "Resend code"],
      "reset-password": ["Clufit", "Email", "Send reset link", "Back to sign in"],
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
});

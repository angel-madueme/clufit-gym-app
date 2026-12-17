// no database
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumePendingAuthSnackbar } from "@/app/components/pending-auth-snackbar";
import { HomeShell } from "@/app/home/home-shell";
import { HomeProviders } from "@/app/home/providers";
import modalStyles from "@/app/home/verification-modal.module.css";
import authStyles from "@/app/auth/auth.module.css";
import { authCopy } from "@/content/auth-copy";

const mocks = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirectMock,
  useRouter: () => ({
    push: mocks.pushMock,
    refresh: mocks.refreshMock,
  }),
}));

vi.mock("@/server/auth/get-current-user", () => ({
  getCurrentUser: mocks.getCurrentUserMock,
}));

import HomePage from "@/app/home/page";

function makeDefaultFetchMock(resendOffsetMs = 60_000) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === "/api/auth/request-code") {
      return new Response(
        JSON.stringify({
          ok: true,
          resendAfter: new Date(Date.now() + resendOffsetMs).toISOString(),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

function renderHomeShell({
  email = "amy@example.com",
  emailVerified = false,
} = {}) {
  return render(
    <HomeProviders>
      <HomeShell email={email} emailVerified={emailVerified} />
    </HomeProviders>,
  );
}

function pasteOrFillCode(code: string) {
  const box1 = screen.getByLabelText(authCopy.verifyModal.digitLabels[0]);
  fireEvent.paste(box1, {
    clipboardData: {
      getData: () => code,
    },
  });
}

beforeEach(() => {
  const layout = readFileSync(resolve("src/app/layout.tsx"), "utf8");
  const language = layout.match(/<html\s+lang="([^"]+)"/)?.[1];
  document.documentElement.lang = language ?? "en";
  document.title = "Home | Clufit";

  mocks.getCurrentUserMock.mockReset();
  mocks.redirectMock.mockClear();
  mocks.pushMock.mockReset();
  mocks.refreshMock.mockReset();

  vi.stubGlobal("fetch", makeDefaultFetchMock());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("/home server page guard and placeholder", () => {
  it("redirects to /auth#sign-in when getCurrentUser returns null", async () => {
    mocks.getCurrentUserMock.mockResolvedValue(null);

    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/auth#sign-in");
    expect(mocks.redirectMock).toHaveBeenCalledWith("/auth#sign-in");
  });

  it("renders the banner for unverified accounts without requesting a code on page load and shows no member data", async () => {
    const fetchSpy = makeDefaultFetchMock();
    vi.stubGlobal("fetch", fetchSpy);

    mocks.getCurrentUserMock.mockResolvedValue({
      userId: "user-1",
      memberId: "member-1",
      email: "amy@example.com",
      emailVerified: false,
    });

    const element = await HomePage();
    render(element);

    expect(screen.getByRole("heading", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByText(authCopy.verifyBanner.text)).toBeVisible();
    expect(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    ).toBeEnabled();
    expect(fetchSpy).not.toHaveBeenCalled();

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(
      /Basic|Premium|days this month|Our records show|100001/i,
    );
  });

  it("hides the banner when email is verified and shows no member data", async () => {
    mocks.getCurrentUserMock.mockResolvedValue({
      userId: "user-1",
      memberId: "member-1",
      email: "amy@example.com",
      emailVerified: true,
    });

    const element = await HomePage();
    render(element);

    expect(screen.getByRole("heading", { name: "Home" })).toBeInTheDocument();
    expect(screen.queryByText(authCopy.verifyBanner.text)).toBeNull();

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(
      /Basic|Premium|days this month|Our records show/i,
    );
  });
});

describe("/home verification banner and pop-up", () => {
  it("requests a code on open, supports 6-digit entry/paste/arrows/backspace, and closes on X and Escape without verifying", async () => {
    renderHomeShell({ email: "amy@example.com", emailVerified: false });

    expect(screen.queryByRole("dialog")).toBeNull();

    const bannerBtn = screen.getByRole("button", {
      name: authCopy.verifyBanner.button,
    });
    fireEvent.click(bannerBtn);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(dialog).getByRole("heading", { name: authCopy.verifyModal.title }),
    ).toBeVisible();
    expect(
      within(dialog).getByText(
        "Enter the 6-digit code we sent to amy@example.com.",
      ),
    ).toBeVisible();

    const boxes = authCopy.verifyModal.digitLabels.map((label) =>
      within(dialog).getByLabelText(label),
    ) as HTMLInputElement[];

    expect(boxes[0]).toHaveAttribute("autocomplete", "one-time-code");
    expect(boxes[1]).toHaveAttribute("autocomplete", "off");
    await waitFor(() => expect(boxes[0]).toBeEnabled());
    await waitFor(() => expect(boxes[0]).toHaveFocus());

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/auth/request-code",
      expect.objectContaining({ method: "POST" }),
    );

    const submit = within(dialog).getByRole("button", {
      name: authCopy.verifyModal.button,
    });
    expect(submit.parentElement).toHaveClass(authStyles.formActions);
    expect(submit.parentElement?.parentElement).toHaveClass(authStyles.form);
    expect(submit.parentElement?.previousElementSibling).toHaveClass(modalStyles.otpRow);
    expect(submit).toBeDisabled();

    // Typing ignores non-digits and auto-advances.
    fireEvent.change(boxes[0], { target: { value: "a1" } });
    expect(boxes[0].value).toBe("1");
    expect(boxes[1]).toHaveFocus();

    fireEvent.change(boxes[1], { target: { value: "2" } });
    expect(boxes[2]).toHaveFocus();

    // Arrow keys & Backspace navigation.
    fireEvent.keyDown(boxes[2], { key: "ArrowLeft" });
    expect(boxes[1]).toHaveFocus();
    fireEvent.keyDown(boxes[1], { key: "ArrowRight" });
    expect(boxes[2]).toHaveFocus();

    fireEvent.keyDown(boxes[2], { key: "Backspace" });
    expect(boxes[1]).toHaveFocus();
    expect(boxes[1].value).toBe("");

    // Pasting 6 digits fills every box and enables Verify.
    pasteOrFillCode("123456");
    expect(boxes.map((box) => box.value).join("")).toBe("123456");
    expect(submit).toBeEnabled();

    // Closing with Escape leaves banner unverified and returns focus.
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(authCopy.verifyBanner.text)).toBeVisible();
    expect(bannerBtn).toHaveFocus();

    // Reopen calls request-code once on the new open and closes via X button cleanly.
    fireEvent.click(bannerBtn);
    const reopened = await screen.findByRole("dialog");
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    fireEvent.click(
      within(reopened).getByRole("button", {
        name: authCopy.verifyModal.closeLabel,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(authCopy.verifyBanner.text)).toBeVisible();
  });

  it("disables boxes and Verify while request-code runs and shows generic error when request-code fails", async () => {
    let resolveRequest!: (response: Response) => void;
    const pendingRequest = new Promise<Response>((resolve) => {
      resolveRequest = resolve;
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(pendingRequest)
      .mockRejectedValueOnce(new Error("Network error"));
    vi.stubGlobal("fetch", fetchMock);

    renderHomeShell();
    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );
    const dialog = await screen.findByRole("dialog");

    const boxes = authCopy.verifyModal.digitLabels.map((label) =>
      within(dialog).getByLabelText(label),
    ) as HTMLInputElement[];
    const submit = within(dialog).getByRole("button", {
      name: authCopy.verifyModal.button,
    });

    await waitFor(() => {
      for (const box of boxes) expect(box).toBeDisabled();
      expect(submit).toBeDisabled();
    });

    resolveRequest(
      new Response(JSON.stringify({ code: "INTERNAL_ERROR" }), { status: 500 }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.generic,
    );

    // Close and reopen when network fails -> shows generic error.
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: authCopy.verifyModal.closeLabel,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );
    const reopened = await screen.findByRole("dialog");
    expect(await within(reopened).findByRole("alert")).toHaveTextContent(
      authCopy.errors.generic,
    );
  });

  it("keeps boxes enabled on INVALID_CODE and disables input on EXPIRED_CODE or TOO_MANY_ATTEMPTS until Resend code succeeds", async () => {
    let resolveVerifyPending!: (response: Response) => void;
    const pendingVerify = new Promise<Response>((resolve) => {
      resolveVerifyPending = resolve;
    });

    const immediateResendIso = new Date(Date.now() - 1_000).toISOString();
    const nextResendIso = new Date(Date.now() + 60_000).toISOString();

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === "/api/auth/request-code") {
        return new Response(
          JSON.stringify({ ok: true, resendAfter: immediateResendIso }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/auth/resend-code") {
        return new Response(
          JSON.stringify({ ok: true, resendAfter: nextResendIso }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    // Queue verify responses sequentially while letting request-code/resend-code work cleanly.
    const verifyResponses = [
      () => pendingVerify,
      () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: "RATE_LIMITED",
              error: authCopy.errors.rateLimited,
            }),
            {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": "45",
              },
            },
          ),
        ),
      () => Promise.resolve(new Response("Server error", { status: 500 })),
      () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: "EXPIRED_CODE",
              error: authCopy.errors.expiredCode,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          ),
        ),
      () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: "TOO_MANY_ATTEMPTS",
              error: authCopy.errors.tooManyWrongCodes,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          ),
        ),
    ];

    const wrappedFetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input) === "/api/auth/verify-email") {
        const next = verifyResponses.shift();
        if (next) return next();
      }
      return fetchMock(input, init);
    });
    vi.stubGlobal("fetch", wrappedFetch);

    renderHomeShell();
    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );
    const dialog = await screen.findByRole("dialog");

    const submit = within(dialog).getByRole("button", {
      name: authCopy.verifyModal.button,
    });
    const boxes = authCopy.verifyModal.digitLabels.map((label) =>
      within(dialog).getByLabelText(label),
    ) as HTMLInputElement[];
    await waitFor(() => expect(boxes[0]).toBeEnabled());

    // 1. INVALID_CODE: shows error, keeps boxes enabled, clears digits, focuses box 1, shakes row.
    pasteOrFillCode("111111");
    fireEvent.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(submit).toHaveAttribute("aria-busy", "true");

    resolveVerifyPending(
      new Response(
        JSON.stringify({
          code: "INVALID_CODE",
          error: authCopy.errors.invalidCode,
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      ),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.invalidCode,
    );
    await waitFor(() => expect(boxes[0]).toHaveFocus());
    expect(boxes[0].value).toBe("");
    for (const box of boxes) expect(box).toBeEnabled();
    expect(boxes[0].parentElement).toHaveClass(modalStyles.otpRowShake);

    // Keep JSDOM animation frames on real timers while advancing the server wait.
    // Switching its active frame interval to fake timers can strand later focus callbacks.
    // 2. RATE_LIMITED keeps inputs editable but blocks submit and resend for 45 seconds.
    vi.useFakeTimers({toFake:["Date", "setTimeout", "clearTimeout"]});
    pasteOrFillCode("222222");
    await act(async () => { fireEvent.click(submit); await vi.advanceTimersByTimeAsync(10); });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(authCopy.errors.rateLimited);
    for (const box of boxes) expect(box).toBeEnabled();
    expect(submit).toBeDisabled();
    expect(within(dialog).getByRole("button", {name:authCopy.verifyModal.resend})).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(44_000); });
    expect(submit).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(submit).toBeEnabled();
    vi.useRealTimers();

    pasteOrFillCode("333333");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.generic,
    );
    for (const box of boxes) expect(box).toBeEnabled();

    // 3. EXPIRED_CODE: shows error and disables all 6 boxes and Verify email button until Resend code.
    pasteOrFillCode("444444");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.expiredCode,
    );
    for (const box of boxes) expect(box).toBeDisabled();
    expect(submit).toBeDisabled();

    // Resending clears error, re-enables boxes, and focuses first box.
    fireEvent.click(
      within(dialog).getByRole("button", { name: authCopy.verifyModal.resend }),
    );
    await waitFor(() => expect(within(dialog).queryByRole("alert")).toBeNull());
    await waitFor(() => {
      for (const box of boxes) expect(box).toBeEnabled();
      expect(boxes[0]).toHaveFocus();
    });

    // 4. TOO_MANY_ATTEMPTS: shows error and disables all 6 boxes and Verify email button until Resend code.
    pasteOrFillCode("555555");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.tooManyWrongCodes,
    );
    for (const box of boxes) expect(box).toBeDisabled();
    expect(submit).toBeDisabled();
  });

  it("renders only one of countdown or Resend code at any moment, and anchors snack bar without transformed ancestors", async () => {
    vi.useFakeTimers();
    const baseTime = new Date("2026-01-15T12:00:00.000Z");
    vi.setSystemTime(baseTime);
    const firstResendAfterIso = new Date(
      baseTime.getTime() + 3_000,
    ).toISOString();
    const nextResendAfterIso = new Date(
      baseTime.getTime() + 63_000,
    ).toISOString();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) => {
        if (String(input) === "/api/auth/request-code") {
          return new Response(
            JSON.stringify({ ok: true, resendAfter: firstResendAfterIso }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ ok: true, resendAfter: nextResendAfterIso }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    // Load actual modal stylesheet so computed styles accurately reflect CSS rules in jsdom.
    const modalCss = readFileSync(
      resolve("src/app/home/verification-modal.module.css"),
      "utf8",
    )
      .replace(/\.overlay/g, `.${modalStyles.overlay}`)
      .replace(/\.modalContainer/g, `.${modalStyles.modalContainer}`);
    const style = document.createElement("style");
    style.textContent = modalCss;
    document.head.append(style);

    try {
      renderHomeShell();

      fireEvent.click(
        screen.getByRole("button", { name: authCopy.verifyBanner.button }),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });

      const dialog = screen.getByRole("dialog");

      // During cooldown: countdown is present, Resend code button does not exist in DOM.
      expect(within(dialog).getByText("0:03")).toBeInTheDocument();
      expect(within(dialog).getByText(/Resend code in/)).toBeInTheDocument();
      expect(
        within(dialog).queryByRole("button", {
          name: authCopy.verifyModal.resend,
          hidden: true,
        }),
      ).toBeNull();
      expect(within(dialog).queryByText(authCopy.verifyModal.resend)).toBeNull();

      // At zero: Resend code button exists, countdown text no longer exists in DOM.
      await act(async () => {
        vi.advanceTimersByTime(3_000);
      });

      const resendBtn = within(dialog).getByRole("button", {
        name: authCopy.verifyModal.resend,
      });
      expect(resendBtn).toBeEnabled();
      expect(within(dialog).queryByText(/Resend code in/)).toBeNull();

      await act(async () => {
        fireEvent.click(resendBtn);
      });

      // After resend: returns to countdown only, shows snackbar inside dialog.
      expect(within(dialog).getByText("1:00")).toBeInTheDocument();
      expect(
        within(dialog).queryByRole("button", {
          name: authCopy.verifyModal.resend,
          hidden: true,
        }),
      ).toBeNull();

      const snackbar = within(dialog).getByRole("status");
      expect(snackbar).toHaveTextContent(authCopy.snackbar.resendSuccess);
      expect(dialog.contains(snackbar)).toBe(true);
      const snackbarViewport = snackbar.parentElement as HTMLElement;
      expect(snackbarViewport).toHaveAttribute(
        "data-snackbar-portal",
        "dialog",
      );

      // Verify no ancestor of the snackbar viewport creates a fixed-position containing block.
      let ancestor: HTMLElement | null = snackbarViewport.parentElement;
      while (ancestor) {
        const computed = window.getComputedStyle(ancestor);
        expect(["", "none"]).toContain(computed.transform);
        expect(["", "none"]).toContain(computed.filter);
        expect(["", "none"]).toContain(computed.perspective);
        expect(["", "none"]).toContain(computed.contain);
        expect(["", "auto"]).toContain(computed.willChange);
        ancestor = ancestor.parentElement;
      }

      // Closing the snackbar inside the dialog does NOT close the pop-up.
      const snackbarClose = within(snackbar).getByRole("button", {
        name: authCopy.snackbar.closeLabel,
      });
      snackbarClose.focus();
      expect(snackbarClose).toHaveFocus();
      fireEvent.click(snackbarClose);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
    } finally {
      style.remove();
    }
  });

  it("closes modal, refreshes router, removes banner, and shows verified snackbar on success", async () => {
    renderHomeShell();
    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );

    const dialog = await screen.findByRole("dialog");
    const box1 = within(dialog).getByLabelText(
      authCopy.verifyModal.digitLabels[0],
    );
    await waitFor(() => expect(box1).toBeEnabled());

    pasteOrFillCode("654321");
    fireEvent.click(
      within(dialog).getByRole("button", { name: authCopy.verifyModal.button }),
    );

    await waitFor(() => expect(mocks.refreshMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText(authCopy.verifyBanner.text)).toBeNull();

    const snackbar = screen.getByRole("status");
    expect(snackbar).toHaveTextContent(authCopy.snackbar.verifySuccess);
    expect(snackbar.parentElement).toHaveAttribute(
      "data-snackbar-portal",
      "page",
    );
  });

  it("passes axe checks on banner and open verification pop-up with snackbar", async () => {
    renderHomeShell();

    const bannerScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(bannerScan.violations).toEqual([]);

    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );
    await screen.findByRole("dialog");

    const modalScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(modalScan.violations).toEqual([]);
  });

  it("moves focus into the dialog before making main inert without aria-hidden, and removes inert before restoring focus", async () => {
    renderHomeShell();
    const bannerButton = screen.getByRole("button", {
      name: authCopy.verifyBanner.button,
    });
    const mainEl = document.querySelector("main")!;
    expect(mainEl).not.toHaveAttribute("aria-hidden");
    expect(mainEl).not.toHaveAttribute("inert");

    fireEvent.click(bannerButton);
    const dialog = await screen.findByRole("dialog");

    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(document.activeElement?.closest("[aria-hidden='true']")).toBeNull();
    expect(mainEl).not.toHaveAttribute("aria-hidden");
    await waitFor(() => expect(mainEl).toHaveAttribute("inert"));

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: authCopy.verifyModal.closeLabel,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mainEl).not.toHaveAttribute("inert");
    await waitFor(() => expect(bannerButton).toHaveFocus());
  });

  it("renders Sign out on /home, calls POST /api/auth/sign-out, and routes to /auth#sign-in", async () => {
    renderHomeShell({ emailVerified: true });

    const signOutBtn = screen.getByRole("button", {
      name: authCopy.signOut.button,
    });
    expect(signOutBtn).toBeEnabled();

    fireEvent.click(signOutBtn);

    await waitFor(() =>
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/auth/sign-out",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() =>
      expect(mocks.pushMock).toHaveBeenCalledWith("/auth#sign-in"),
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("opens Delete account dialog, handles errors and focus, schedules deletion with snackbar handoff, and passes axe", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === "/api/auth/delete-account") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          email?: string;
        };
        if (parsed.email === "wrong@example.test") {
          return new Response(
            JSON.stringify({
              code: "INVALID_CONFIRMATION",
              error: authCopy.errors.invalidConfirmation,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }
        if (parsed.email === "rate@example.test") {
          return new Response(
            JSON.stringify({
              code: "RATE_LIMITED",
              error: authCopy.errors.rateLimited,
            }),
            {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": "60",
              },
            },
          );
        }
        if (parsed.email === "err@example.test") {
          return new Response("Server error", { status: 500 });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderHomeShell({ emailVerified: true });
    const deleteTrigger = screen.getByRole("button", {
      name: authCopy.deleteAccount.button,
    });
    const mainEl = document.querySelector("main")!;

    fireEvent.click(deleteTrigger);
    const dialog = await screen.findByRole("dialog", {
      name: authCopy.deleteAccount.dialogTitle,
    });
    expect(dialog).toHaveTextContent(`${authCopy.deleteAccount.dialogText} ${authCopy.deleteAccount.confirmationText}`);
    expect(dialog).not.toHaveTextContent("amy@example.com");
    expect(within(dialog).getByText(authCopy.deleteAccount.dialogText)).not.toHaveClass(/confirmationSupporting/);
    expect(within(dialog).getByText(authCopy.deleteAccount.confirmationText)).toHaveClass(/confirmationSupporting/);

    const emailInput = within(dialog).getByLabelText(
      authCopy.deleteAccount.emailLabel,
    );
    await waitFor(() => expect(emailInput).toHaveFocus());
    await waitFor(() => expect(mainEl).toHaveAttribute("inert"));

    const confirmBtn = within(dialog).getByRole("button", {
      name: authCopy.deleteAccount.confirmButton,
    });
    expect(within(dialog).getByRole("button", { name: authCopy.deleteAccount.cancelButton })).toHaveClass(authStyles.tertiaryButton);
    expect(confirmBtn.parentElement).toHaveClass(authStyles.formActions);
    expect(confirmBtn.parentElement?.parentElement).toHaveClass(authStyles.form);
    expect(within(dialog).getByRole("button", { name: authCopy.deleteAccount.cancelButton }).parentElement).toBe(confirmBtn.parentElement);
    expect(confirmBtn).toBeDisabled();

    const dialogScan = await axe.run(document, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(dialogScan.violations).toEqual([]);

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: authCopy.deleteAccount.cancelButton,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mainEl).not.toHaveAttribute("inert");
    await waitFor(() => expect(deleteTrigger).toHaveFocus());

    fireEvent.click(deleteTrigger);
    const dialog2 = await screen.findByRole("dialog", {
      name: authCopy.deleteAccount.dialogTitle,
    });
    const emailInput2 = within(dialog2).getByLabelText(
      authCopy.deleteAccount.emailLabel,
    );
    const confirmBtn2 = within(dialog2).getByRole("button", {
      name: authCopy.deleteAccount.confirmButton,
    });

    fireEvent.change(emailInput2, { target: { value: "wrong@example.test" } });
    expect(confirmBtn2).toBeEnabled();
    fireEvent.click(confirmBtn2);
    expect(await within(dialog2).findByRole("alert")).toHaveTextContent(
      authCopy.errors.invalidConfirmation,
    );
    expect(emailInput2).toHaveFocus();

    vi.useFakeTimers({toFake:["Date", "setTimeout", "clearTimeout"]});
    fireEvent.change(emailInput2, { target: { value: "rate@example.test" } });
    await act(async () => { fireEvent.click(confirmBtn2); await vi.advanceTimersByTimeAsync(10); });
    expect(within(dialog2).getByRole("alert")).toHaveTextContent(authCopy.errors.rateLimited);
    expect(confirmBtn2).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(confirmBtn2).toBeEnabled();
    vi.useRealTimers();

    fireEvent.change(emailInput2, { target: { value: "err@example.test" } });
    fireEvent.click(confirmBtn2);
    expect(await within(dialog2).findByRole("alert")).toHaveTextContent(
      authCopy.errors.generic,
    );

    fireEvent.change(emailInput2, { target: { value: "amy@example.com" } });
    fireEvent.click(confirmBtn2);
    await waitFor(() =>
      expect(mocks.pushMock).toHaveBeenCalledWith("/auth#sign-in"),
    );
    expect(consumePendingAuthSnackbar()).toBe(
      authCopy.snackbar.accountDeletionScheduled,
    );
  });
});


describe("Shared dialog focus behavior", () => {
  it.each(["delete","verify"])("wraps Tab and Shift+Tab inside the %s dialog", async kind => {
    vi.stubGlobal("fetch", makeDefaultFetchMock(-1000));
    renderHomeShell({emailVerified:kind==="delete"});
    fireEvent.click(screen.getByRole("button",{name:kind==="delete"?authCopy.deleteAccount.button:authCopy.verifyBanner.button}));
    const dialog=await screen.findByRole("dialog");
    const first=within(dialog).getByRole("button",{name:"Close"});
    const last=await within(dialog).findByRole("button",{name:kind==="delete"?"Cancel":"Resend code"});
    await waitFor(()=>expect(last).toBeEnabled());
    last.focus();fireEvent.keyDown(last,{key:"Tab"});expect(first).toHaveFocus();
    first.focus();fireEvent.keyDown(first,{key:"Tab",shiftKey:true});expect(last).toHaveFocus();
  });

  it("focuses Resend only after an exhausted challenge has committed enabled controls", async () => {
    const fallback=makeDefaultFetchMock(-1000);
    vi.stubGlobal("fetch",vi.fn<typeof fetch>(async (input,init)=>String(input)==="/api/auth/verify-email"
      ? Response.json({code:"EXPIRED_CODE"},{status:400}) : fallback(input,init)));
    renderHomeShell();
    fireEvent.click(screen.getByRole("button",{name:authCopy.verifyBanner.button}));
    const dialog=await screen.findByRole("dialog");
    await waitFor(()=>expect(within(dialog).getByLabelText(authCopy.verifyModal.digitLabels[0])).toBeEnabled());
    pasteOrFillCode("123456");
    fireEvent.click(within(dialog).getByRole("button",{name:authCopy.verifyModal.button}));
    const resend=within(dialog).getByRole("button",{name:authCopy.verifyModal.resend});
    await waitFor(()=>expect(resend).toHaveFocus());
    expect(resend).toBeEnabled();
  });

  it("moves focus to the Home heading when verification removes its opener", async () => {
    renderHomeShell();
    fireEvent.click(screen.getByRole("button",{name:authCopy.verifyBanner.button}));
    const dialog=await screen.findByRole("dialog");
    await waitFor(()=>expect(within(dialog).getByLabelText(authCopy.verifyModal.digitLabels[0])).toBeEnabled());
    pasteOrFillCode("123456");
    fireEvent.click(within(dialog).getByRole("button",{name:authCopy.verifyModal.button}));
    await waitFor(()=>expect(screen.getByRole("heading",{name:"Home"})).toHaveFocus());
    expect(screen.queryByText(authCopy.verifyBanner.text)).toBeNull();
  });
  it("hides the account email in the delete description and disables autocomplete and spellcheck", async () => {
    const email="a".repeat(120)+"@example.test";
    renderHomeShell({email,emailVerified:true});
    fireEvent.click(screen.getByRole("button",{name:authCopy.deleteAccount.button}));
    const dialog=await screen.findByRole("dialog",{name:authCopy.deleteAccount.dialogTitle});
    expect(dialog).toHaveTextContent(`${authCopy.deleteAccount.dialogText} ${authCopy.deleteAccount.confirmationText}`);
    expect(dialog).not.toHaveTextContent(email);
    const input=within(dialog).getByLabelText(authCopy.deleteAccount.emailLabel);
    expect(input).toHaveAttribute("autocomplete","off");
    expect(input).toHaveAttribute("spellcheck","false");
    expect(within(dialog).queryByRole("button",{name:authCopy.showPassword})).toBeNull();
    const modalCss=readFileSync(resolve("src/app/home/delete-account-modal.module.css"),"utf8");
    expect(modalCss).toMatch(/\.confirmationSupporting\s*\{[^}]*font-size:\s*var\(--type-body-small-emphasized-font-size\)/);
    expect(modalCss).toMatch(/@media\s*\(min-width:\s*768px\)\s*\{[\s\S]*\.confirmationSupporting\s*\{[^}]*font-size:\s*var\(--type-body-medium-emphasized-font-size\)/);
  });

});

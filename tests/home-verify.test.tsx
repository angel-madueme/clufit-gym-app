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
import { HomeShell } from "@/app/home/home-shell";
import { HomeProviders } from "@/app/home/providers";
import modalStyles from "@/app/home/verification-modal.module.css";
import { authCopy } from "@/content/auth-copy";

const mocks = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
  getVerificationResendAfterMock: vi.fn(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirectMock,
  useRouter: () => ({
    push: vi.fn(),
    refresh: mocks.refreshMock,
  }),
}));

vi.mock("@/server/auth/get-current-user", () => ({
  getCurrentUser: mocks.getCurrentUserMock,
}));

vi.mock("@/server/auth/verify-email", () => ({
  getVerificationResendAfter: mocks.getVerificationResendAfterMock,
}));

import HomePage from "@/app/home/page";

function renderHomeShell({
  email = "amy@example.com",
  emailVerified = false,
  initialResendAfterIso = null as string | null,
} = {}) {
  return render(
    <HomeProviders>
      <HomeShell
        email={email}
        emailVerified={emailVerified}
        initialResendAfterIso={initialResendAfterIso}
      />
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
  mocks.getVerificationResendAfterMock.mockReset();
  mocks.redirectMock.mockClear();
  mocks.refreshMock.mockReset();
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

  it("renders the banner for unverified accounts and shows no member data", async () => {
    mocks.getCurrentUserMock.mockResolvedValue({
      userId: "user-1",
      memberId: "member-1",
      email: "amy@example.com",
      emailVerified: false,
    });
    mocks.getVerificationResendAfterMock.mockResolvedValue(null);

    const element = await HomePage();
    render(element);

    expect(screen.getByRole("heading", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByText(authCopy.verifyBanner.text)).toBeVisible();
    expect(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    ).toBeEnabled();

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
    expect(mocks.getVerificationResendAfterMock).not.toHaveBeenCalled();

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(
      /Basic|Premium|days this month|Our records show/i,
    );
  });
});

describe("/home verification banner and pop-up", () => {
  it("opens lazily, supports 6-digit entry/paste/arrows/backspace, and closes on X and Escape without verifying", async () => {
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
    await waitFor(() => expect(boxes[0]).toHaveFocus());

    const submit = within(dialog).getByRole("button", {
      name: authCopy.verifyModal.button,
    });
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

    // Reopen and close via X button.
    fireEvent.click(bannerBtn);
    const reopened = await screen.findByRole("dialog");
    fireEvent.click(
      within(reopened).getByRole("button", {
        name: authCopy.verifyModal.closeLabel,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(authCopy.verifyBanner.text)).toBeVisible();
  });

  it("maps error codes cleanly, clears and focuses first digit on code error, and keeps banner", async () => {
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
            code: "EXPIRED_CODE",
            error: authCopy.errors.expiredCode,
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "TOO_MANY_ATTEMPTS",
            error: authCopy.errors.tooManyWrongCodes,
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
            headers: { "Content-Type": "application/json", "Retry-After": "45" },
          },
        ),
      )
      .mockResolvedValueOnce(new Response("Server error", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    renderHomeShell();
    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );
    const dialog = await screen.findByRole("dialog");

    const submit = within(dialog).getByRole("button", {
      name: authCopy.verifyModal.button,
    });
    const box1 = within(dialog).getByLabelText(
      authCopy.verifyModal.digitLabels[0],
    ) as HTMLInputElement;

    pasteOrFillCode("111111");
    fireEvent.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(submit).toHaveAttribute("aria-busy", "true");

    resolvePending(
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
    await waitFor(() => expect(box1).toHaveFocus());
    expect(box1.value).toBe("");
    expect(box1.parentElement).toHaveClass(modalStyles.otpRowShake);

    pasteOrFillCode("222222");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.expiredCode,
    );
    await waitFor(() => expect(box1.value).toBe(""));

    pasteOrFillCode("333333");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.tooManyWrongCodes,
    );

    pasteOrFillCode("444444");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.rateLimited,
    );

    pasteOrFillCode("555555");
    fireEvent.click(submit);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      authCopy.errors.generic,
    );
  });

  it("derives resend countdown from server timestamp, shows Resend code at zero, and keeps snackbar inside open dialog", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T12:00:00.000Z"));
    const initialResendAfterIso = new Date("2026-01-15T12:00:03.000Z").toISOString();
    const nextResendAfterIso = new Date("2026-01-15T12:01:03.000Z").toISOString();

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({ ok: true, resendAfter: nextResendAfterIso }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    renderHomeShell({ initialResendAfterIso });

    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );
    await vi.runOnlyPendingTimersAsync();

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("0:03")).toBeInTheDocument();

    expect(
      within(dialog).queryByRole("button", {
        name: authCopy.verifyModal.resend,
      }),
    ).toBeNull();
    const hiddenResend = within(dialog)
      .getByText(authCopy.verifyModal.resend)
      .closest("button");
    expect(hiddenResend).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });

    const resendBtn = within(dialog).getByRole("button", {
      name: authCopy.verifyModal.resend,
    });
    expect(resendBtn).toBeEnabled();

    await act(async () => {
      fireEvent.click(resendBtn);
    });

    const snackbar = within(dialog).getByRole("status");
    expect(snackbar).toHaveTextContent(authCopy.snackbar.resendSuccess);
    expect(dialog.contains(snackbar)).toBe(true);
    expect(snackbar.parentElement).toHaveAttribute(
      "data-snackbar-portal",
      "dialog",
    );

    // Closing the snackbar inside the dialog does NOT close the pop-up.
    const snackbarClose = within(snackbar).getByRole("button", {
      name: authCopy.snackbar.closeLabel,
    });
    snackbarClose.focus();
    expect(snackbarClose).toHaveFocus();
    fireEvent.click(snackbarClose);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes modal, refreshes router, removes banner, and shows verified snackbar on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    renderHomeShell();
    fireEvent.click(
      screen.getByRole("button", { name: authCopy.verifyBanner.button }),
    );

    const dialog = await screen.findByRole("dialog");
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
});

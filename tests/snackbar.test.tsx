// no database
import { act, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SNACKBAR_AUTO_DISMISS_MS,
  SnackbarProvider,
  useSnackbar,
} from "@/app/components/snackbar-provider";
import styles from "@/app/components/snackbar.module.css";
import { authCopy } from "@/content/auth-copy";

function SnackbarHarness({ withModalHost = false }: { withModalHost?: boolean }) {
  const { showSnackbar, registerModalHost } = useSnackbar();

  return (
    <div>
      <button
        type="button"
        onClick={() => showSnackbar(authCopy.snackbar.verifySuccess)}
      >
        Show verified
      </button>
      <button
        type="button"
        onClick={() => showSnackbar(authCopy.snackbar.resendSuccess)}
      >
        Show resent
      </button>
      {withModalHost ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Test dialog"
          ref={(node) => registerModalHost(node)}
        />
      ) : null}
    </div>
  );
}

beforeEach(() => {
  const layout = readFileSync(resolve("src/app/layout.tsx"), "utf8");
  const language = layout.match(/<html\s+lang="([^"]+)"/)?.[1];
  document.documentElement.lang = language ?? "en";
  document.title = "Home | Clufit";
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Snackbar", () => {
  it("auto-dismisses after 6 seconds and pauses on hover and focus", () => {
    vi.useFakeTimers();

    render(
      <SnackbarProvider>
        <SnackbarHarness />
      </SnackbarProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show verified" }));

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(authCopy.snackbar.verifySuccess);
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status.parentElement).toHaveAttribute("data-snackbar-portal", "page");
    expect(status.querySelector("path")?.getAttribute("pathLength")).toBe("1");

    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Hover pauses the remaining 2s countdown indefinitely.
    fireEvent.mouseEnter(status);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.mouseLeave(status);
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    // Focus inside pauses the remaining 1s countdown.
    const closeButton = screen.getByRole("button", {
      name: authCopy.snackbar.closeLabel,
    });
    fireEvent.focus(closeButton);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByRole("status")).toBeInTheDocument();

    fireEvent.blur(closeButton, { relatedTarget: null });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("resets the 6-second timer when replaced and closes immediately on X click", () => {
    vi.useFakeTimers();

    render(
      <SnackbarProvider>
        <SnackbarHarness />
      </SnackbarProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show verified" }));
    act(() => {
      vi.advanceTimersByTime(SNACKBAR_AUTO_DISMISS_MS - 500);
    });

    fireEvent.click(screen.getByRole("button", { name: "Show resent" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      authCopy.snackbar.resendSuccess,
    );

    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      authCopy.snackbar.resendSuccess,
    );

    fireEvent.click(
      screen.getByRole("button", { name: authCopy.snackbar.closeLabel }),
    );
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders inside the registered modal dialog host and honors prefers-reduced-motion", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(
        <SnackbarProvider>
          <SnackbarHarness withModalHost />
        </SnackbarProvider>,
      );

      fireEvent.click(screen.getByRole("button", { name: "Show resent" }));

      const dialog = screen.getByRole("dialog");
      const status = screen.getByRole("status");
      expect(dialog.contains(status)).toBe(true);
      expect(status.parentElement).toHaveAttribute(
        "data-snackbar-portal",
        "dialog",
      );
      expect(status.parentElement).toHaveClass(styles.reducedMotion);

      const { violations } = await axe.run(document, {
        rules: { "color-contrast": { enabled: false } },
      });
      expect(violations).toEqual([]);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("uses full mobile width with safe-area bottom offset and smaller mobile padding", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/components/snackbar.module.css"),
      "utf8",
    );
    expect(css).toContain("left: var(--layout-page-inline-padding-compact);");
    expect(css).toContain("right: var(--layout-page-inline-padding-compact);");
    expect(css).toContain("env(safe-area-inset-bottom, var(--space-00))");
    expect(css).toContain("justify-content: space-between;");
    expect(css).toContain("padding: var(--space-08) var(--space-12);");
    expect(css).toContain("padding: var(--space-12) var(--space-16);");
  });
});

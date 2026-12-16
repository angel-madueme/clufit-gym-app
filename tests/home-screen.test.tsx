// no database
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatClufitDate, formatClufitTime } from "@/app/home/format-date";
import { HomeScreen, type HomeStatusData } from "@/app/home/home-screen";
import { metadata as homeMetadata } from "@/app/home/page";

const BASE_SAMPLE: HomeStatusData = {
  state: "success",
  tier: "Basic",
  expiryDateIso: "2026-01-15",
  daysTrainedThisMonth: 12,
  suggestedQuestions: [
    {
      id: "days-trained-this-month",
      text: "Days I trained this month",
      intent: "PRIVATE_ATTENDANCE",
    },
  ],
};

describe("Home screen (PRD 6.2, FR-10 to FR-13)", () => {
  it("The screen renders with no network, using cached data", () => {
    render(
      <HomeScreen
        data={{
          ...BASE_SAMPLE,
          isOfflineCached: true,
          lastUpdatedIso: "2026-01-15T13:05:00Z",
        }}
      />
    );

    expect(screen.getByText("Last updated 14:05")).toBeInTheDocument();
    expect(
      screen.getByText("Your tier is Basic. Your membership runs to 15 Jan 2026.")
    ).toBeInTheDocument();
  });

  it("Tapping Days I trained this month makes no Gemini call", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<HomeScreen data={BASE_SAMPLE} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Days I trained this month" })
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("Names the status cards and suggested question controls from their visible labels", () => {
    render(<HomeScreen data={BASE_SAMPLE} />);

    expect(
      screen.getByRole("article", {
        name: "[copy needed: membership status label]",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("article", {
        name: "[copy needed: days trained label]",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", {
        name: "[copy needed: suggested questions heading]",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", {
        name: "[copy needed: suggested questions heading]",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Days I trained this month" })
    ).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(
      screen.getByRole("button", { name: "Days I trained this month" })
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "[copy needed: tapped question response]"
    );
  });

  it("A new member with no check ins sees 0 days this month.", () => {
    render(
      <HomeScreen
        data={{
          ...BASE_SAMPLE,
          state: "empty",
          daysTrainedThisMonth: 0,
        }}
      />
    );

    expect(screen.getByText("0 days this month.")).toBeInTheDocument();
  });

  it("Shows I cannot read your records right now with no handoff button in error state", () => {
    render(
      <HomeScreen
        data={{
          ...BASE_SAMPLE,
          state: "error",
        }}
      />
    );

    expect(
      screen.getByText("I cannot read your records right now")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("Renders tier, expiry date, and days trained this month from fixed sample object", () => {
    render(<HomeScreen data={BASE_SAMPLE} />);

    expect(
      screen.getByText("Your tier is Basic. Your membership runs to 15 Jan 2026.")
    ).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });

  it("Shows no balance before the PRD 5.4 balance launch condition is met", () => {
    render(<HomeScreen data={BASE_SAMPLE} />);

    expect(screen.queryByText(/outstanding/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/credit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Recorded up to/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/naira/i)).not.toBeInTheDocument();
  });

  it("Formats DATE like 15 Jan 2026 without Intl and time like 14:05 on 24 hour clock", () => {
    const intlSpy = vi.spyOn(Intl, "DateTimeFormat");

    expect(formatClufitDate("2026-01-15")).toBe("15 Jan 2026");
    expect(formatClufitTime("2026-01-15T13:05:00Z")).toBe("14:05");
    expect(intlSpy).not.toHaveBeenCalled();

    intlSpy.mockRestore();
  });

  it("Exports the Home page title metadata", () => {
    expect(homeMetadata).toEqual({ title: "Home" });
  });

  it("Sizes suggested question buttons with padding only and no fixed height or width", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/home/home-screen.module.css"),
      "utf8"
    );
    const match = css.match(/\.questionButton\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const declarations = match?.[1] ?? "";
    expect(declarations).not.toMatch(
      /(?:^|[;\s])(?:min-height|min-width|height|width)\s*:/i
    );
    expect(declarations).not.toMatch(/--sizing-/);
    expect(declarations).toMatch(/padding\s*:\s*var\(--space-/);
  });
});

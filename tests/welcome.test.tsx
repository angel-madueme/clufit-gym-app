// no database
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import WelcomePage from "@/app/(marketing)/page";
import { WelcomePageContent } from "@/app/(marketing)/welcome-page-content";
import {
  getFeatureBarTransform,
  getStageFromProgress,
  getTargetScrollYForStage,
  getTrackScrollProgress,
} from "@/app/(marketing)/what-it-does-progress";

function mockMatchMedia(reducedMotion: boolean, isMediumUp = true) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches:
        (query === "(prefers-reduced-motion: reduce)" && reducedMotion) ||
        (query === "(min-width: 768px)" && isMediumUp),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function getHeroFrames(container: HTMLElement) {
  const sections = container.querySelectorAll("main > section");
  const heroSection = sections[0] as HTMLElement;
  const wideFrame = heroSection.querySelector(
    '[data-frame="wide"]'
  ) as HTMLElement;
  const narrowFrame = heroSection.querySelector(
    '[data-frame="narrow"]'
  ) as HTMLElement;
  return { heroSection, wideFrame, narrowFrame };
}

describe("Welcome page marketing sections (FR-87)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("Opens with no session and carries Sample across both hero frames and all six feature previews", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePage />);

    const { wideFrame, narrowFrame } = getHeroFrames(container);
    expect(within(wideFrame).getByText("Sample")).toBeInTheDocument();
    expect(within(narrowFrame).getByText("Sample")).toBeInTheDocument();

    const whatItDoes = container.querySelector("#what-it-does") as HTMLElement;
    const panels = whatItDoes.querySelectorAll("[data-illustration]");
    expect(panels).toHaveLength(6);
    for (const panel of panels) {
      expect(within(panel as HTMLElement).getByText("Sample")).toBeInTheDocument();
    }

    expect(screen.getAllByText("Sample")).toHaveLength(8);
  });

  it("Renders member-facing hero copy with no eyebrow and a single Get Started link to /activate", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePage />);
    const { heroSection } = getHeroFrames(container);

    expect(screen.queryByText("For gym owners")).not.toBeInTheDocument();
    const heroHeading = within(heroSection).getByRole("heading", {
      name: "Your gym. Your membership. Your records.",
    });
    expect(heroHeading).toBeInTheDocument();
    expect(
      Array.from(heroHeading.querySelectorAll("span")).map(
        (node) => node.textContent
      )
    ).toEqual(["Your gym.", "Your membership.", "Your records."]);
    const subcopy = within(heroSection).getByText(
      "Get reliable answers from your gym's records, check in, track your visits, and renew your membership without waiting in line"
    );
    expect(subcopy).toBeInTheDocument();
    expect(heroHeading.parentElement).toBe(subcopy.parentElement);
    expect(
      within(heroSection).queryByText(
        "No activation code yet? Ask at your gym's front desk"
      )
    ).not.toBeInTheDocument();
    expect(
      within(heroSection).queryByText(/front desk/i)
    ).not.toBeInTheDocument();

    const heroLinks = within(heroSection).getAllByRole("link");
    expect(heroLinks).toHaveLength(1);
    expect(heroLinks[0]).toHaveAccessibleName("Get Started");
    expect(heroLinks[0]).toHaveAttribute("href", "/activate");
    expect(
      within(heroSection).queryByRole("link", { name: "See how it works" })
    ).not.toBeInTheDocument();
  });

  it("Renders navigation with Clufit wordmark, What it does link, and single Get Started link", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePage />);
    const header = container.querySelector("header") as HTMLElement;

    expect(
      within(header).getByRole("link", { name: "Clufit" })
    ).toHaveAttribute("href", "/");
    expect(
      within(header).getByRole("link", { name: "What it does" })
    ).toHaveAttribute("href", "#what-it-does");
    expect(
      within(header).queryByRole("link", { name: "Trust" })
    ).not.toBeInTheDocument();
    expect(
      within(header).queryByRole("link", { name: "Launch plan" })
    ).not.toBeInTheDocument();

    const getStarted = within(header).getByRole("link", {
      name: "Get Started",
    });
    expect(getStarted).toHaveAttribute("href", "/activate");
  });

  it("Has no WhatsApp link anywhere on the page", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePageContent />);

    expect(
      screen.queryByRole("link", { name: /whatsapp/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /whatsapp/i })
    ).not.toBeInTheDocument();

    const allLinks = container.querySelectorAll("a[href]");
    for (const link of allLinks) {
      expect(link.getAttribute("href")).not.toMatch(/wa\.me/i);
    }
  });

  it("Shows no price anywhere on the page", () => {
    mockMatchMedia(false);
    render(<WelcomePageContent />);

    expect(screen.queryByText(/naira/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/₦/)).not.toBeInTheDocument();
    expect(screen.queryByText(/NGN/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/50,000|100,000|15,000/)).not.toBeInTheDocument();
  });

  it("Cycles views every 6 seconds in the hero wide frame and clicking a chip stops cycling", () => {
    vi.useFakeTimers();
    mockMatchMedia(false);

    const { container } = render(<WelcomePageContent />);
    const { wideFrame } = getHeroFrames(container);

    expect(
      within(wideFrame).getByText("Saturday class starts at 08:00.")
    ).toBeInTheDocument();
    expect(
      within(wideFrame).getByText("Last confirmed 15 Jan 2026")
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(
      within(wideFrame).getByRole("button", {
        name: "Days I trained this month",
      })
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(wideFrame).getByText("12 days this month.")
    ).toBeInTheDocument();

    fireEvent.click(
      within(wideFrame).getByRole("button", { name: "Can I get a refund?" })
    );
    expect(
      within(wideFrame).getByText(
        "Refunds, waivers, discounts and cancellations are decided by the gym. Please ask Amaka."
      )
    ).toBeInTheDocument();
    expect(
      within(wideFrame).getByRole("button", { name: "Send this to Amaka." })
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(12000);
    });
    expect(
      within(wideFrame).getByText(
        "Refunds, waivers, discounts and cancellations are decided by the gym. Please ask Amaka."
      )
    ).toBeInTheDocument();
  });

  it("Shows chip 1 with its answer in the hero wide frame and no cycling under prefers-reduced-motion", () => {
    vi.useFakeTimers();
    mockMatchMedia(true);

    const { container } = render(<WelcomePageContent />);
    const { wideFrame } = getHeroFrames(container);

    expect(
      within(wideFrame).getByText("Saturday class starts at 08:00.")
    ).toBeInTheDocument();
    expect(
      within(wideFrame).getByText("Last confirmed 15 Jan 2026")
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(18000);
    });

    expect(
      within(wideFrame).getByText("Saturday class starts at 08:00.")
    ).toBeInTheDocument();
    expect(
      within(wideFrame).queryByText("12 days this month.")
    ).not.toBeInTheDocument();
  });

  it("Renders the decorative dot-grid canvas with aria-hidden", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePage />);

    const canvas = container.querySelector("canvas");
    expect(canvas).toBeInTheDocument();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
  });

  it("Draws a static diamond grid and skips hover animation under prefers-reduced-motion", () => {
    mockMatchMedia(true);
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 480,
      height: 320,
      top: 0,
      left: 0,
      right: 480,
      bottom: 320,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");

    const { container } = render(<WelcomePage />);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d") as unknown as {
      fill: ReturnType<typeof vi.fn>;
    };

    const initialFillCalls = ctx.fill.mock.calls.length;
    expect(initialFillCalls).toBeGreaterThan(0);

    rafSpy.mockClear();
    fireEvent.pointerMove(canvas, {
      clientX: 440,
      clientY: 280,
      pointerType: "mouse",
    });

    expect(rafSpy).not.toHaveBeenCalled();
    expect(ctx.fill.mock.calls.length).toBe(initialFillCalls);
  });

  it("Shows the approved string in the hero narrow frame and replays check-in dots on hover, focus and tap", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePage />);

    const { narrowFrame } = getHeroFrames(container);
    expect(within(narrowFrame).getByText("Sample")).toBeInTheDocument();
    expect(
      within(narrowFrame).getByText("12 days this month.")
    ).toBeInTheDocument();

    const narrowCard = within(narrowFrame).getByRole("button");
    expect(narrowCard).toHaveAttribute("data-animation-state", "playing");
    expect(narrowCard).toHaveAttribute("data-play-count", "1");

    fireEvent.mouseEnter(narrowCard);
    expect(narrowCard).toHaveAttribute("data-play-count", "2");

    fireEvent.focus(narrowCard);
    expect(narrowCard).toHaveAttribute("data-play-count", "3");

    fireEvent.click(narrowCard);
    expect(narrowCard).toHaveAttribute("data-play-count", "4");
  });

  it("Shows the final static state in the hero narrow frame under prefers-reduced-motion", () => {
    mockMatchMedia(true);
    const { container } = render(<WelcomePage />);

    const { narrowFrame } = getHeroFrames(container);
    const narrowCard = within(narrowFrame).getByRole("button");

    expect(narrowCard).toHaveAttribute("data-animation-state", "static");
    expect(narrowCard).toHaveAttribute("data-play-count", "0");

    fireEvent.mouseEnter(narrowCard);
    fireEvent.focus(narrowCard);
    fireEvent.click(narrowCard);

    expect(narrowCard).toHaveAttribute("data-play-count", "0");
    expect(narrowCard).toHaveAttribute("data-animation-state", "static");
  });

  it("Renders Problem and What It Does member headlines, lines, Clock icon container, and six icon containers", () => {
    mockMatchMedia(false);
    const { container } = render(<WelcomePage />);

    expect(
      screen.getByRole("heading", {
        name: "Simple questions should not need a queue.",
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Getting a straight answer from your gym takes more effort than it should."
      )
    ).toBeInTheDocument();

    const problemGrid = container.querySelector(
      "[data-problem-grid='true']"
    ) as HTMLElement;
    expect(problemGrid).toBeInTheDocument();
    expect(
      problemGrid.querySelectorAll("[data-problem-column]")
    ).toHaveLength(3);
    expect(
      within(problemGrid).getByRole("heading", { name: "Waiting in line" })
    ).toBeInTheDocument();
    expect(
      within(problemGrid).getByText(
        "A busy desk means a wait, even for something as small as a class time."
      )
    ).toBeInTheDocument();
    expect(
      within(problemGrid).getByRole("heading", { name: "Different answers" })
    ).toBeInTheDocument();
    expect(
      within(problemGrid).getByText(
        "Ask two people and you can hear two different answers."
      )
    ).toBeInTheDocument();
    expect(
      within(problemGrid).getByRole("heading", { name: "Closed means silence" })
    ).toBeInTheDocument();
    expect(
      within(problemGrid).getByText(
        "Evening questions wait until the desk opens again."
      )
    ).toBeInTheDocument();

    const clockCol = problemGrid.querySelector(
      "[data-problem-column='waiting-in-line']"
    ) as HTMLElement;
    expect(
      clockCol.querySelector("[data-icon-container='primary'] svg.lucide-clock")
    ).toBeInTheDocument();

    const problemIconContainers = problemGrid.querySelectorAll(
      "[data-icon-container]"
    );
    expect(
      Array.from(problemIconContainers).map((el) =>
        el.getAttribute("data-icon-container")
      )
    ).toEqual(["primary", "secondary", "tertiary"]);

    const whatItDoes = container.querySelector("#what-it-does") as HTMLElement;
    expect(
      within(whatItDoes).getByRole("heading", {
        name: "What you can do with Clufit.",
      })
    ).toBeInTheDocument();
    expect(
      within(whatItDoes).getByText(
        "Everything below runs on your phone, so the desk stays free for what only people can do."
      )
    ).toBeInTheDocument();

    const featureButtons = whatItDoes.querySelectorAll("button[data-feature-id]");
    expect(featureButtons).toHaveLength(6);

    const expectedTitles = [
      "Answers from your gym",
      "Your attendance",
      "Simple check-in",
      "Renew from your phone",
      "A real person when needed",
      "Only approved answers",
    ];
    expect(
      Array.from(featureButtons).map(
        (btn) =>
          btn.querySelector("span:first-child > span:first-child")?.textContent
      )
    ).toEqual(expectedTitles);

    const featureIconContainers = whatItDoes.querySelectorAll(
      "[data-icon-container]"
    );
    expect(featureIconContainers).toHaveLength(6);
    expect(
      Array.from(featureIconContainers).map((el) =>
        el.getAttribute("data-icon-container")
      )
    ).toEqual([
      "primary",
      "secondary",
      "tertiary",
      "primary",
      "secondary",
      "tertiary",
    ]);
  });

  it("Keeps exactly one row expanded, shows member lines, and switches all six illustrations including This is wrong", () => {
    mockMatchMedia(false, true);
    const scrollToMock = vi.fn();
    Object.defineProperty(window, "scrollTo", {
      writable: true,
      value: scrollToMock,
    });

    const { container } = render(<WelcomePage />);
    const whatItDoes = container.querySelector("#what-it-does") as HTMLElement;
    const rows = Array.from(
      whatItDoes.querySelectorAll("button[data-feature-id]")
    );

    const expectedIds = [
      "records",
      "attendance",
      "checkin",
      "renew",
      "handoff",
      "approval",
    ];
    const expectedLines = [
      "Get answers from information your gym keeps up to date, with the source and the date it was last confirmed.",
      "See how many days you trained this month, without asking the desk.",
      "Check in with the daily code shown at your gym.",
      "A confirmed renewal extends your membership straight away, with a receipt.",
      "When your gym has no answer on file, Clufit says so and opens WhatsApp to a named member of the gym's team.",
      "Answers come only from what your gym has approved, and you can report any answer that looks wrong.",
    ];

    const panels = Array.from(
      whatItDoes.querySelectorAll("[data-illustration]")
    ) as HTMLElement[];

    rows.forEach((row, index) => {
      fireEvent.click(row);
      const expandedNow = rows.filter(
        (candidate) => candidate.getAttribute("aria-expanded") === "true"
      );
      expect(expandedNow).toHaveLength(1);
      expect(expandedNow[0]).toHaveAttribute(
        "data-feature-id",
        expectedIds[index]
      );
      expect(
        within(whatItDoes).getByText(expectedLines[index] as string)
      ).toBeInTheDocument();

      panels.forEach((panel, panelIndex) => {
        expect(panel).toHaveAttribute(
          "data-active",
          panelIndex === index ? "true" : "false"
        );
        expect(panel).toHaveAttribute(
          "aria-hidden",
          panelIndex === index ? "false" : "true"
        );
      });

      const activePanel = panels[index] as HTMLElement;
      if (index === 0) {
        expect(
          within(activePanel).getByText("What time is the Saturday class?")
        ).toBeInTheDocument();
      } else if (index === 1) {
        expect(
          within(activePanel).getByText("12 days this month.")
        ).toBeInTheDocument();
      } else if (index === 2) {
        expect(within(activePanel).getByText("4")).toBeInTheDocument();
        expect(within(activePanel).getByText("9")).toBeInTheDocument();
      } else if (index === 3) {
        expect(within(activePanel).getByText("Pending")).toBeInTheDocument();
        expect(within(activePanel).getByText("Active")).toBeInTheDocument();
        expect(within(activePanel).getByText("Receipt")).toBeInTheDocument();
      } else if (index === 4) {
        expect(
          within(activePanel).getByRole("button", {
            name: "Send this to Amaka.",
          })
        ).toBeInTheDocument();
      } else if (index === 5) {
        expect(within(activePanel).getByText("Approved")).toBeInTheDocument();
        expect(
          within(activePanel).getByRole("button", { name: "This is wrong" })
        ).toBeInTheDocument();
      }
    });

    expect(scrollToMock).toHaveBeenCalled();
  });

  it("Updates active stage forward and backward during desktop scroll inside requestAnimationFrame", () => {
    mockMatchMedia(false, true);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    const { container } = render(<WelcomePage />);
    const whatItDoes = container.querySelector("#what-it-does") as HTMLElement;
    const track = whatItDoes.querySelector(
      "[data-mode='desktop-scroll']"
    ) as HTMLElement;
    const sticky = track.firstElementChild as HTMLElement;

    let mockTrackTop = 0;
    vi.spyOn(track, "getBoundingClientRect").mockImplementation(() => ({
      top: mockTrackTop,
      bottom: mockTrackTop + 1400,
      height: 1400,
      left: 0,
      right: 1000,
      width: 1000,
      x: 0,
      y: mockTrackTop,
      toJSON: () => ({}),
    }));
    Object.defineProperty(sticky, "offsetHeight", {
      configurable: true,
      value: 200,
    });

    mockTrackTop = -600;
    act(() => {
      fireEvent.scroll(window);
    });
    expect(
      whatItDoes.querySelector("button[aria-expanded='true']")
    ).toHaveAttribute("data-feature-id", "renew");

    mockTrackTop = -220;
    act(() => {
      fireEvent.scroll(window);
    });
    expect(
      whatItDoes.querySelector("button[aria-expanded='true']")
    ).toHaveAttribute("data-feature-id", "attendance");
  });

  it("Maps progress to stage accurately at boundaries and in reverse", () => {
    expect(getStageFromProgress(-0.2, 6)).toEqual({
      activeIndex: 0,
      stageProgress: 0,
    });
    expect(getStageFromProgress(0, 6)).toEqual({
      activeIndex: 0,
      stageProgress: 0,
    });
    expect(getStageFromProgress(0.16, 6).activeIndex).toBe(0);
    expect(getStageFromProgress(1 / 6, 6).activeIndex).toBe(1);
    expect(getStageFromProgress(2 / 6, 6).activeIndex).toBe(2);
    expect(getStageFromProgress(0.5, 6).activeIndex).toBe(3);
    expect(getStageFromProgress(4 / 6, 6).activeIndex).toBe(4);
    expect(getStageFromProgress(5 / 6, 6).activeIndex).toBe(5);
    expect(getStageFromProgress(1, 6)).toEqual({
      activeIndex: 5,
      stageProgress: 1,
    });
    expect(getStageFromProgress(1.5, 6)).toEqual({
      activeIndex: 5,
      stageProgress: 1,
    });

    const reverseInputs = [1, 0.8, 0.55, 0.35, 0.2, 0];
    expect(
      reverseInputs.map((value) => getStageFromProgress(value, 6).activeIndex)
    ).toEqual([5, 4, 3, 2, 1, 0]);

    expect(getTrackScrollProgress(0, 1400, 200)).toBe(0);
    expect(getTrackScrollProgress(-600, 1400, 200)).toBe(0.5);
    expect(getTrackScrollProgress(-1200, 1400, 200)).toBe(1);
    expect(getTargetScrollYForStage(500, 1400, 200, 0, 6)).toBe(500);
    expect(getTargetScrollYForStage(500, 1400, 200, 3, 6)).toBeCloseTo(
      500 + 1200 * (3.05 / 6)
    );
  });

  it("Works as a mobile accordion below 768px with one row open at a time and no sticky scrolling", () => {
    mockMatchMedia(false, false);
    const scrollToMock = vi.fn();
    Object.defineProperty(window, "scrollTo", {
      writable: true,
      value: scrollToMock,
    });

    const { container } = render(<WelcomePage />);
    const whatItDoes = container.querySelector("#what-it-does") as HTMLElement;
    const track = whatItDoes.querySelector("[data-mode]") as HTMLElement;
    expect(track).toHaveAttribute("data-mode", "mobile-accordion");

    const rows = Array.from(
      whatItDoes.querySelectorAll("button[data-feature-id]")
    );
    expect(rows[0]).toHaveAttribute("aria-expanded", "true");
    expect(
      within(whatItDoes).getByText(
        "Get answers from information your gym keeps up to date, with the source and the date it was last confirmed."
      )
    ).toBeInTheDocument();

    fireEvent.click(rows[3] as HTMLElement);

    expect(rows[0]).toHaveAttribute("aria-expanded", "false");
    expect(rows[3]).toHaveAttribute("aria-expanded", "true");
    expect(
      within(whatItDoes).queryByText(
        "Get answers from information your gym keeps up to date, with the source and the date it was last confirmed."
      )
    ).not.toBeInTheDocument();
    expect(
      within(whatItDoes).getByText(
        "A confirmed renewal extends your membership straight away, with a receipt."
      )
    ).toBeInTheDocument();
    expect(scrollToMock).not.toHaveBeenCalled();

    const featureList = rows[0]?.parentElement as HTMLElement;
    const rails = featureList.querySelectorAll("[data-measured]");
    expect(rails).toHaveLength(1);
    const rail = rails[0] as HTMLElement;
    expect(rail).toHaveAttribute("aria-hidden", "true");
    expect(rail.style.getPropertyValue("--bar-fill-scale")).toBe("1");
    for (const row of rows) {
      expect(row.querySelector("[data-measured]")).toBeNull();
    }

    const recordsPanel = whatItDoes.querySelector(
      '[data-illustration="records"]'
    ) as HTMLElement;
    const renewPanel = whatItDoes.querySelector(
      '[data-illustration="renew"]'
    ) as HTMLElement;
    expect(recordsPanel).toHaveAttribute("data-active", "true");
    expect(recordsPanel).toHaveAttribute("aria-hidden", "false");
    expect(renewPanel).toHaveAttribute("data-active", "false");
    expect(renewPanel).toHaveAttribute("aria-hidden", "true");
  });

  it("Uses reduced motion with no smooth scrolling and final states in What It Does", () => {
    mockMatchMedia(true, true);
    const scrollToMock = vi.fn();
    Object.defineProperty(window, "scrollTo", {
      writable: true,
      value: scrollToMock,
    });

    const { container } = render(<WelcomePage />);
    const whatItDoes = container.querySelector("#what-it-does") as HTMLElement;
    expect(whatItDoes).toHaveAttribute("data-reduced-motion", "true");

    const stage = whatItDoes.querySelector(
      "[data-reduced-motion='true']"
    ) as HTMLElement;
    expect(stage).toBeInTheDocument();

    const rows = whatItDoes.querySelectorAll("button[data-feature-id]");
    fireEvent.click(rows[5] as HTMLElement);

    expect(rows[5]).toHaveAttribute("aria-expanded", "true");
    expect(scrollToMock).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "auto" })
    );
  });

  it("Shows the hamburger button only on mobile below 768px", () => {
    mockMatchMedia(false, true);
    const desktopRender = render(<WelcomePage />);
    expect(
      within(desktopRender.container).queryByRole("button", {
        name: "Open menu",
      })
    ).not.toBeInTheDocument();
    desktopRender.unmount();

    mockMatchMedia(false, false);
    const mobileRender = render(<WelcomePage />);
    const header = mobileRender.container.querySelector("header") as HTMLElement;
    expect(
      within(header).getByRole("button", { name: "Open menu" })
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      within(header).queryByRole("link", { name: "What it does" })
    ).not.toBeInTheDocument();
  });

  it("Opens and closes mobile menu sheet, updates aria-expanded, traps focus, locks scroll, and removes sheet after closing animation", () => {
    mockMatchMedia(false, false);
    const { container } = render(<WelcomePage />);
    const header = container.querySelector("header") as HTMLElement;

    const trigger = within(header).getByRole("button", { name: "Open menu" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(document.body.style.overflow).toBe("");

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-label", "Close menu");
    expect(document.body.style.overflow).toBe("hidden");

    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.className).toMatch(/menuSheetOpening/);

    const closeBtn = within(dialog).getByRole("button", { name: "Close menu" });
    expect(document.activeElement).toBe(closeBtn);

    const whatItDoesLink = within(dialog).getByRole("link", {
      name: "What it does",
    });
    const getStartedLink = within(dialog).getByRole("link", {
      name: "Get Started",
    });
    expect(whatItDoesLink).toHaveAttribute("href", "#what-it-does");
    expect(getStartedLink).toHaveAttribute("href", "/activate");

    // Shift+Tab from first item wraps to last item
    fireEvent.keyDown(document, { key: "Shift" });
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(getStartedLink);

    // Tab from last item wraps back to first item
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Escape starts close animation, restores focus, keeps dialog in DOM until animationend
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByRole("dialog", { name: "Menu" }).className).toMatch(
      /menuSheetClosing/
    );

    fireEvent.animationEnd(screen.getByRole("dialog", { name: "Menu" }));
    expect(
      screen.queryByRole("dialog", { name: "Menu" })
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("Closes the mobile menu when choosing a link or resizing to 768px+", () => {
    const mediumListeners = new Set<(event: MediaQueryListEvent) => void>();
    let mediumMatches = false;

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === "(min-width: 768px)" ? mediumMatches : false,
        media: query,
        onchange: null,
        addEventListener: (
          _type: string,
          listener: (event: MediaQueryListEvent) => void
        ) => {
          if (query === "(min-width: 768px)") {
            mediumListeners.add(listener);
          }
        },
        removeEventListener: (
          _type: string,
          listener: (event: MediaQueryListEvent) => void
        ) => {
          mediumListeners.delete(listener);
        },
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    const { container } = render(<WelcomePage />);
    const trigger = within(container).getByRole("button", {
      name: "Open menu",
    });

    // Open then click a link -> closes menu
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    fireEvent.click(within(dialog).getByRole("link", { name: "What it does" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.animationEnd(screen.getByRole("dialog", { name: "Menu" }));
    expect(
      screen.queryByRole("dialog", { name: "Menu" })
    ).not.toBeInTheDocument();

    // Open again, then grow viewport to >= 768px -> auto-closes
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();

    act(() => {
      mediumMatches = true;
      for (const listener of mediumListeners) {
        listener({
          matches: true,
          media: "(min-width: 768px)",
        } as MediaQueryListEvent);
      }
    });

    expect(
      screen.queryByRole("dialog", { name: "Menu" })
    ).not.toBeInTheDocument();
  });

  it("Renders mobile menu sheet without animation classes under prefers-reduced-motion", () => {
    mockMatchMedia(true, false);
    const { container } = render(<WelcomePage />);
    const trigger = within(container).getByRole("button", {
      name: "Open menu",
    });

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(dialog.className).not.toMatch(/menuSheetOpening|menuSheetClosing/);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close menu" }));
    expect(
      screen.queryByRole("dialog", { name: "Menu" })
    ).not.toBeInTheDocument();
  });

  it("Sizes every marketing button with padding only and no fixed height or width", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/(marketing)/welcome.module.css"),
      "utf8"
    );
    const buttonSelectors = [
      ".menuButton",
      ".menuCloseButton",
      ".buttonPrimary",
      ".buttonPrimaryCompact",
      ".buttonPrimaryDisabled",
      ".buttonPrimaryCompactDisabled",
      ".buttonSecondary",
      ".chipButton",
      ".handoffButton",
      ".featureRow",
      ".wrongControl",
    ];

    for (const selector of buttonSelectors) {
      const escaped = selector.replace(".", "\\.");
      const blockRegex = new RegExp(
        `(?:^|\\n)[^{}]*${escaped}(?=[\\s,{])[^{]*\\{([^}]*)\\}`,
        "g"
      );
      const matches = Array.from(css.matchAll(blockRegex));
      expect(matches.length).toBeGreaterThan(0);

      for (const match of matches) {
        const declarations = match[1] ?? "";
        expect(declarations).not.toMatch(
          /(?:^|[;\s])(?:min-height|min-width|height|width)\s*:/i
        );
        expect(declarations).not.toMatch(/--sizing-button|--sizing-icon-button/);
      }
    }
  });

  it("Matches server render state on initial browser hydration across all previews without hydration warnings", async () => {
    mockMatchMedia(true, true);

    const observerCallbacks: IntersectionObserverCallback[] = [];
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = "";
      readonly scrollMargin = "";
      readonly thresholds = [];
      constructor(cb: IntersectionObserverCallback) {
        observerCallbacks.push(cb);
      }
      disconnect() {}
      observe() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      unobserve() {}
    }

    const originalIO = window.IntersectionObserver;
    Object.defineProperty(window, "IntersectionObserver", {
      configurable: true,
      writable: true,
      value: MockIntersectionObserver,
    });

    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const serverHtml = renderToString(<WelcomePage />);
    expect(serverHtml).toContain('data-animation-state="idle"');
    expect(serverHtml).toContain('data-play-count="0"');
    expect(serverHtml).toContain('data-in-view="true"');
    expect(serverHtml).toContain('data-reduced-motion="false"');
    expect(serverHtml).toContain('data-mode="mobile-accordion"');
    expect(serverHtml).toContain('data-measured="false"');

    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = serverHtml;

    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      await act(async () => {
        root = hydrateRoot(container, <WelcomePage />);
      });

      const hydrationCalls = consoleErrorSpy.mock.calls.filter((args) =>
        args.some(
          (arg) =>
            typeof arg === "string" && /hydrat|did not match/i.test(arg)
        )
      );
      expect(hydrationCalls).toHaveLength(0);

      const { narrowFrame } = getHeroFrames(container);
      const narrowCard = within(narrowFrame).getByRole("button");
      expect(narrowCard).toHaveAttribute("data-animation-state", "static");
      expect(narrowCard).toHaveAttribute("data-play-count", "0");
    } finally {
      await act(async () => {
        root?.unmount();
      });
      container.remove();
      Object.defineProperty(window, "IntersectionObserver", {
        configurable: true,
        writable: true,
        value: originalIO,
      });
    }
  });

  it("Uses IntersectionObserver in CheckinPreview so initial client state is idle before view entry", () => {
    mockMatchMedia(false, true);

    const observerCallbacks: IntersectionObserverCallback[] = [];
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = "";
      readonly scrollMargin = "";
      readonly thresholds = [];
      constructor(cb: IntersectionObserverCallback) {
        observerCallbacks.push(cb);
      }
      disconnect() {}
      observe() {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      unobserve() {}
    }

    const originalIO = window.IntersectionObserver;
    Object.defineProperty(window, "IntersectionObserver", {
      configurable: true,
      writable: true,
      value: MockIntersectionObserver,
    });

    try {
      const { container } = render(<WelcomePage />);
      const { narrowFrame } = getHeroFrames(container);
      const narrowCard = within(narrowFrame).getByRole("button");

      expect(narrowCard).toHaveAttribute("data-animation-state", "idle");
      expect(narrowCard).toHaveAttribute("data-play-count", "0");

      act(() => {
        for (const callback of observerCallbacks) {
          callback(
            [{ isIntersecting: true } as IntersectionObserverEntry],
            {} as IntersectionObserver
          );
        }
      });

      expect(narrowCard).toHaveAttribute("data-animation-state", "playing");
      expect(narrowCard).toHaveAttribute("data-play-count", "1");

      fireEvent.mouseEnter(narrowCard);
      expect(narrowCard).toHaveAttribute("data-play-count", "2");
    } finally {
      Object.defineProperty(window, "IntersectionObserver", {
        configurable: true,
        writable: true,
        value: originalIO,
      });
    }
  });

  it("Computes single-bar position and scale for first, middle, last rows, 0/100% progress, mobile, and reduced motion", () => {
    const firstRow = getFeatureBarTransform({
      rowIndex: 0,
      rowCount: 6,
      rowTop: 1,
      rowHeight: 80,
      listHeight: 487,
      dividerHeight: 1,
      stageProgress: 0.5,
      isDesktop: true,
      prefersReducedMotion: false,
    });
    expect(firstRow).toEqual({
      startPx: 0,
      spanPx: 81,
      windowScaleY: 81 / 487,
      fillScaleY: 0.5,
    });

    const middleRow = getFeatureBarTransform({
      rowIndex: 2,
      rowCount: 6,
      rowTop: 162,
      rowHeight: 81,
      listHeight: 487,
      dividerHeight: 1,
      stageProgress: 0,
      isDesktop: true,
      prefersReducedMotion: false,
    });
    expect(middleRow).toEqual({
      startPx: 163,
      spanPx: 80,
      windowScaleY: 80 / 487,
      fillScaleY: 0,
    });

    const lastRowFull = getFeatureBarTransform({
      rowIndex: 5,
      rowCount: 6,
      rowTop: 405,
      rowHeight: 81,
      listHeight: 487,
      dividerHeight: 1,
      stageProgress: 1,
      isDesktop: true,
      prefersReducedMotion: false,
    });
    expect(lastRowFull).toEqual({
      startPx: 406,
      spanPx: 81,
      windowScaleY: 81 / 487,
      fillScaleY: 1,
    });

    const mobileRow = getFeatureBarTransform({
      rowIndex: 2,
      rowCount: 6,
      rowTop: 162,
      rowHeight: 81,
      listHeight: 487,
      dividerHeight: 1,
      stageProgress: 0.25,
      isDesktop: false,
      prefersReducedMotion: false,
    });
    expect(mobileRow.fillScaleY).toBe(1);

    const reducedMotionRow = getFeatureBarTransform({
      rowIndex: 2,
      rowCount: 6,
      rowTop: 162,
      rowHeight: 81,
      listHeight: 487,
      dividerHeight: 1,
      stageProgress: 0.25,
      isDesktop: true,
      prefersReducedMotion: true,
    });
    expect(reducedMotionRow.fillScaleY).toBe(1);
  });
});

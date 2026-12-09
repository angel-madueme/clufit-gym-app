// no database
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WelcomePage from "@/app/(marketing)/page";
import { legalCopy } from "@/content/legal-copy";
import sharedStyles from "@/app/(marketing)/welcome.module.css";

const headings = {
  privacy: [
    "1. Who is responsible for your data", "2. What is kept about you",
    "3. Why your data is used", "4. Who sees your data",
    "5. Your questions and Google's AI service", "6. How long your data is kept",
    "7. Your rights", "8. How your data is protected", "9. Children",
    "10. Changes to this policy", "11. Contact",
  ],
  terms: [
    "1. About these terms", "2. Getting access", "3. What Clufit does",
    "4. Your records", "5. Check in", "6. Payments", "7. Using Clufit properly",
    "8. Availability", "9. Responsibility", "10. Ending your use", "11. Changes",
    "12. Governing law", "13. Contact",
  ],
};

const marketingTitle = "Clufit | Gym Membership, Answered Anytime";

function setHash(hash: string) {
  window.history.replaceState(null, "", hash ? `/${hash}` : "/");
}

function renderAtHash(hash: string) {
  setHash(hash);
  return render(<WelcomePage />);
}

function assertLegalView(view: keyof typeof legalCopy) {
  const title = legalCopy[view].title;
  const main = screen.getByRole("main");
  expect(within(main).getByRole("heading", { name: title, level: 1 })).toBeInTheDocument();
  expect(within(main).getByText("Last updated: December 2026")).toBeInTheDocument();
  expect(within(main).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(headings[view]);
  return main;
}

describe("Marketing page legal views (FR-87)", () => {
  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/");
    document.title = marketingTitle;
    vi.restoreAllMocks();
  });

  it("Renders the Privacy Policy view from its hash with its title and eleven sections", () => {
    const { container } = renderAtHash("#privacy-policy");
    const main = assertLegalView("privacy");
    expect(main.querySelectorAll("section")).toHaveLength(11);
    expect(container.querySelector("[data-dot-grid-host='true']")).toBeNull();
    expect(container.querySelector("#problem-heading")).toBeNull();
    expect(container.querySelector("#features")).toBeNull();
    expect(container.querySelector("#closing-cta-heading")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Renders the Terms of Service view from its hash with its title and thirteen sections", () => {
    const { container } = renderAtHash("#terms-of-service");
    const main = assertLegalView("terms");
    expect(main.querySelectorAll("section")).toHaveLength(13);
    expect(container.querySelector("[data-dot-grid-host='true']")).toBeNull();
    expect(container.querySelector("#problem-heading")).toBeNull();
    expect(container.querySelector("#features")).toBeNull();
    expect(container.querySelector("#closing-cta-heading")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Shows only the logo in the header while a legal view is open and the logo links home", () => {
    renderAtHash("#privacy-policy");
    const header = screen.getByRole("banner");
    const links = within(header).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("Clufit");
    expect(links[0]).toHaveAttribute("href", "/");
    expect(within(header).queryByRole("button")).toBeNull();
    expect(within(header).queryByRole("navigation")).toBeNull();
    expect(within(header).queryByRole("link", { name: "Get Started" })).toBeNull();
    expect(within(header).queryByRole("link", { name: "Features" })).toBeNull();
  });

  it("Clears the legal hash and returns to the marketing top when the header logo is clicked", () => {
    renderAtHash("#privacy-policy");
    fireEvent.click(screen.getByRole("banner").querySelector('a[href="/"]') as HTMLAnchorElement);
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("");
    expect(screen.getByRole("heading", { name: /Your gym\./ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Privacy Policy" })).toBeNull();
  });

  it("Hides the marketing sections in a view and restores them when the hash clears", async () => {
    const { container } = renderAtHash("#privacy-policy");
    expect(container.querySelector("#problem-heading")).toBeNull();
    expect(container.querySelector("#features")).toBeNull();
    expect(container.querySelector("#closing-cta-heading")).toBeNull();

    window.history.replaceState(null, "", "/");
    fireEvent(window, new HashChangeEvent("hashchange"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Your gym\./ })).toBeInTheDocument();
      expect(container.querySelector("#problem-heading")).toBeInTheDocument();
      expect(container.querySelector("#features")).toBeInTheDocument();
      expect(container.querySelector("#closing-cta-heading")).toBeInTheDocument();
    });
  });

  it.each(["#unknown", "#features"])("Keeps the marketing page for the %s hash", (hash) => {
    const { container } = renderAtHash(hash);
    expect(container.querySelector("[data-dot-grid-host='true']")).toBeInTheDocument();
    expect(container.querySelector("#features")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Privacy Policy" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Terms of Service" })).toBeNull();
  });

  it("Does not keep #what-it-does as an alias for the Features section", () => {
    const { container } = renderAtHash("#what-it-does");
    expect(container.querySelector("#features")).toBeInTheDocument();
    expect(container.querySelector("#what-it-does")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Privacy Policy" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Terms of Service" })).toBeNull();
  });

  it("Uses real footer links for the two legal hashes", () => {
    render(<WelcomePage />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "#privacy-policy");
    expect(within(footer).getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", "#terms-of-service");
    expect(within(footer).queryAllByRole("button")).toHaveLength(0);
  });

  it("Opens a footer link as a hash view and follows browser Back and Forward", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<WelcomePage />);
    fireEvent.click(screen.getByRole("link", { name: "Privacy Policy" }));
    await waitFor(() => expect(window.location.hash).toBe("#privacy-policy"));
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Terms of Service" }));
    await waitFor(() => expect(window.location.hash).toBe("#terms-of-service"));
    expect(screen.getByRole("heading", { name: "Terms of Service" })).toBeInTheDocument();

    window.history.back();
    await waitFor(() => expect(window.location.hash).toBe("#privacy-policy"));
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();

    window.history.forward();
    await waitFor(() => expect(window.location.hash).toBe("#terms-of-service"));
    expect(screen.getByRole("heading", { name: "Terms of Service" })).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("Moves to the top and focuses the legal title when a view opens", () => {
    renderAtHash("#terms-of-service");
    const title = screen.getByRole("heading", { name: "Terms of Service", level: 1 });
    expect(title).toHaveAttribute("tabindex", "-1");
    expect(title).toHaveFocus();
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("Changes and restores the browser tab title with the legal view", async () => {
    render(<WelcomePage />);
    expect(document.title).toBe(marketingTitle);
    window.history.replaceState(null, "", "/#privacy-policy");
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => expect(document.title).toBe("Privacy Policy | Clufit"));

    window.history.replaceState(null, "", "/");
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => expect(document.title).toBe(marketingTitle));
  });

  it("Keeps three Get Started links on the marketing page", () => {
    render(<WelcomePage />);
    expect(screen.getAllByRole("link", { name: "Get Started" })).toHaveLength(3);
  });

  it("Creates no privacy or terms route under src/app", () => {
    function directories(path: string): string[] {
      return readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? [entry.name, ...directories(join(path, entry.name))] : []
      );
    }
    expect(directories(resolve(process.cwd(), "src/app"))).not.toContain("privacy");
    expect(directories(resolve(process.cwd(), "src/app"))).not.toContain("terms");
  });

  it("Keeps eleven Privacy Policy sections and thirteen Terms sections in order without punctuation dashes", () => {
    expect(legalCopy.privacy.sections).toHaveLength(11);
    expect(legalCopy.terms.sections).toHaveLength(13);
    for (const view of ["privacy", "terms"] as const) {
      expect(legalCopy[view].sections.map((section) => section.heading)).toEqual(headings[view]);
      expect(JSON.stringify(legalCopy[view])).not.toMatch(/[\u2013\u2014]/);
      expect(JSON.stringify(legalCopy[view])).not.toMatch(/\s-\s/);
    }
  });

  it.each(["privacy", "terms"] as const)("Renders every %s paragraph and list item verbatim", (view) => {
    renderAtHash(view === "privacy" ? "#privacy-policy" : "#terms-of-service");
    const sections = screen.getByRole("main").querySelectorAll("section");
    legalCopy[view].sections.forEach((section, sectionIndex) => {
      const element = sections[sectionIndex];
      expect(element).toBeDefined();
      section.blocks.forEach((block, blockIndex) => {
        const rendered = element?.children[blockIndex + 1];
        if (block.type === "paragraph") {
          expect(rendered?.tagName).toBe("P");
          expect(rendered?.textContent).toBe(block.text);
        } else {
          expect(rendered?.tagName).toBe("UL");
          expect(Array.from(rendered?.children ?? []).map((item) => item.textContent)).toEqual([...block.items]);
        }
      });
    });
  });

  it("Fades the legal view with opacity only and respects reduced motion", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/(marketing)/legal.module.css"),
      "utf8"
    );
    expect(css).toMatch(/@keyframes legalViewFadeIn\s*\{\s*from\s*\{\s*opacity:/);
    expect(css).toMatch(/to\s*\{\s*opacity:/);
    expect(css).toMatch(/animation:\s*legalViewFadeIn var\(--motion-duration-base\) var\(--motion-ease-out\) both;/);
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*\.legalView\s*\{\s*animation:\s*none;/);
    expect(css).toContain("var(--layout-legal-reading-max-width)");
    expect(css).toMatch(/@media \(min-width: 768px\)[\s\S]*flex-direction:\s*row;/);
  });

  it.each(["privacy", "terms"] as const)("Uses the Sample badge tokens for the %s updated pill", (view) => {
    const { container } = renderAtHash(view === "privacy" ? "#privacy-policy" : "#terms-of-service");
    const pill = screen.getByText("Last updated: December 2026");
    expect(pill.classList.contains(sharedStyles.sampleBadge)).toBe(true);
    const badgeCss = readFileSync(
      resolve(process.cwd(), "src/app/(marketing)/welcome.module.css"),
      "utf8"
    );
    const badge = badgeCss.match(/\.sampleBadge\s*\{([^}]*)\}/)?.[1] ?? "";
    for (const declaration of [
      "background-color: var(--color-secondary-container)",
      "color: var(--color-on-secondary-container)",
      "border-radius: var(--radius-xs)",
      "padding: var(--space-04) var(--space-12)",
      "font-family: var(--type-label-small-emphasized-font-family)",
      "font-size: var(--type-label-small-emphasized-font-size)",
      "font-weight: var(--type-label-small-emphasized-font-weight)",
      "line-height: var(--type-label-small-emphasized-line-height)",
      "letter-spacing: var(--type-label-small-emphasized-letter-spacing)",
    ]) {
      expect(badge).toContain(declaration);
    }
    expect(container.querySelector("#privacy-policy, #terms-of-service")).toBeNull();
  });

  it("Uses the nav link style for footer legal links and removes underlines in every state", () => {
    render(<WelcomePage />);
    const footer = screen.getByRole("contentinfo");
    for (const name of ["Privacy Policy", "Terms of Service"]) {
      const link = within(footer).getByRole("link", { name });
      expect(link.classList.contains(sharedStyles.navLink)).toBe(true);
      expect(link.className).toContain("textLink");
    }
    const css = readFileSync(
      resolve(process.cwd(), "src/app/(marketing)/legal.module.css"),
      "utf8"
    );
    expect(css).toMatch(/\.textLink,\s*\.textLink:visited,\s*\.textLink:hover,\s*\.textLink:focus,\s*\.textLink:active\s*\{\s*text-decoration:\s*none;/);
    expect(css).not.toMatch(/\.textLink\s*\{[^}]*font-(?:family|size|weight):|\.textLink\s*\{[^}]*color:/s);
  });

  it("Uses the primary hover color, a 200ms color transition and a focus ring on all nav links", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/(marketing)/welcome.module.css"),
      "utf8"
    );
    const tokens = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8");
    const json = JSON.parse(readFileSync(resolve(process.cwd(), "design-tokens.tokens.json"), "utf8")) as {
      linkColorTransition: { duration: string };
    };
    expect(css).toMatch(/\.navLink\s*\{[^}]*transition:\s*color var\(--motion-duration-link\) var\(--motion-ease-standard\);/s);
    expect(css).toMatch(/\.navLink:hover,\s*\.navLink:focus-visible\s*\{\s*color:\s*var\(--color-primary\);/);
    expect(css).toMatch(/\.navLink:focus-visible\s*\{[^}]*outline:\s*var\(--focus-ring-width\) solid var\(--focus-ring-color\);/s);
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*\.navLink,[\s\S]*transition:\s*none;/);
    expect(tokens).toContain("--motion-duration-link: 200ms;");
    expect(json.linkColorTransition.duration).toBe("var(--motion-duration-link)");

    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query === "(min-width: 768px)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const { unmount } = render(<WelcomePage />);
    const navLink = screen.getByRole("link", { name: "Features" });
    const footer = screen.getByRole("contentinfo");
    expect(navLink.classList.contains(sharedStyles.navLink)).toBe(true);
    for (const name of ["Privacy Policy", "Terms of Service"]) {
      expect(within(footer).getByRole("link", { name }).classList.contains(sharedStyles.navLink)).toBe(true);
    }

    unmount();
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    render(<WelcomePage />);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = screen.getByRole("dialog", { name: "Menu" });
    expect(
      within(menu).getByRole("link", { name: "Features" }).classList.contains(sharedStyles.navLink)
    ).toBe(true);
  });

  it("Uses the requested responsive legal spacing while preserving section-internal gaps", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/app/(marketing)/legal.module.css"),
      "utf8"
    );
    expect(css).toMatch(/\.legalContent\s*\{[^}]*margin-top:\s*var\(--space-08\);/s);
    expect(css).toMatch(/\.updated\s*\{[^}]*margin-bottom:\s*var\(--space-40\);/s);
    expect(css).toMatch(/\.section\s*\{[^}]*gap:\s*var\(--space-12\);[^}]*margin-bottom:\s*var\(--space-32\);/s);
    expect(css).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.updated\s*\{\s*margin-bottom:\s*var\(--space-48\);\s*\}\s*\.section\s*\{\s*margin-bottom:\s*var\(--space-40\);/);
    expect(css).toMatch(/\.section li \+ li\s*\{\s*margin-top:\s*var\(--space-08\);/);
  });
});

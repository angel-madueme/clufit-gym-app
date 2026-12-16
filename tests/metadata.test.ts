// no database
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "--mock-font" }),
}));

describe("Route titles and marketing metadata", () => {
  it("Configures default Clufit title, template, and light/dark themeColor in root layout", async () => {
    const { metadata, viewport } = await import("@/app/layout");
    expect(metadata.title).toEqual({
      default: "Clufit",
      template: "%s | Clufit",
    });
    expect(viewport.viewportFit).toBe("cover");
    expect(viewport.themeColor).toEqual([
      { media: "(prefers-color-scheme: light)", color: "#F5F7FF" },
      { media: "(prefers-color-scheme: dark)", color: "#10172B" },
    ]);
  });

  it("Sets the marketing page absolute title and description", async () => {
    const { metadata } = await import("@/app/(marketing)/page");
    expect(metadata.title).toEqual({
      absolute: "Clufit | Gym Membership, Answered Anytime",
    });
    expect(metadata.description).toBe(
      "Get reliable answers from your gym's records, check in, track your visits and renew your membership from your phone."
    );
  }, 15_000);

  it("Sets the /home page short title", async () => {
    const { metadata } = await import("@/app/home/page");
    expect(metadata.title).toBe("Home");
  }, 15_000);
});

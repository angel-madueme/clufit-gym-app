// no database
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("App icon and local fonts", () => {
  it("Parses src/app/icon.svg as valid XML with no parser error or double-hyphen comments", () => {
    const svg = readFileSync(
      resolve(process.cwd(), "src/app/icon.svg"),
      "utf8"
    );
    const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");

    expect(parsed.querySelector("parsererror")).toBeNull();
    expect(parsed.documentElement.tagName.toLowerCase()).toBe("svg");
    expect(svg).not.toMatch(/<!--[\s\S]*?--[\s\S]*?-->/);
  });

  it("Uses next/font/local rather than next/font/google in src/app/layout.tsx", () => {
    const layoutSource = readFileSync(
      resolve(process.cwd(), "src/app/layout.tsx"),
      "utf8"
    );

    expect(layoutSource).toContain('from "next/font/local"');
    expect(layoutSource).not.toContain("next/font/google");
  });
});

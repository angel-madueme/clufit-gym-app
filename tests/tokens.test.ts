// no database
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

function extractCssDeclarations(blockBody: string): Map<string, string> {
  const declarations = new Map<string, string>();
  const matches = blockBody.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi);
  for (const match of matches) {
    const name = match[1];
    const value = match[2];
    if (name && value) {
      declarations.set(name.trim(), value.trim());
    }
  }
  return declarations;
}

function findMediaBlock(css: string, mediaQuery: string): string {
  const escaped = mediaQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startMatch = css.match(new RegExp(`@media\\s*${escaped}\\s*\\{`));
  if (!startMatch || startMatch.index === undefined) {
    throw new Error(`Missing @media ${mediaQuery} block in tokens.css`);
  }

  let depth = 0;
  const openIndex = startMatch.index + startMatch[0].length - 1;
  for (let index = openIndex; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return css.slice(openIndex + 1, index);
      }
    }
  }

  throw new Error(`Unclosed @media ${mediaQuery} block in tokens.css`);
}

function resolveCssVar(
  value: string,
  declarations: Map<string, string>
): string {
  let resolved = value.trim();
  for (let depth = 0; depth < 8; depth += 1) {
    const ref = resolved.match(/^var\((--[a-z0-9-]+)\)$/i);
    if (!ref?.[1]) {
      break;
    }
    const next = declarations.get(ref[1]);
    if (!next) {
      break;
    }
    resolved = next.trim();
  }
  return resolved;
}

function relativeLuminance(hex: string): number {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    ?.map((pair) => {
      const channel = Number.parseInt(pair, 16) / 255;
      return channel <= 0.03928
        ? channel / 12.92
        : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
  if (!channels || channels.length !== 3) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function collectSourceFiles(dirPath: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if ([".css", ".ts", ".tsx"].includes(extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Automatic dark mode, contrast, and token hygiene", () => {
  const tokensPath = resolve(process.cwd(), "src/styles/tokens.css");
  const jsonPath = resolve(process.cwd(), "design-tokens.tokens.json");

  it("Defines every non-brand light color role and gradient frame token inside @media (prefers-color-scheme: dark) with a single dark block", () => {
    const css = readFileSync(tokensPath, "utf8");
    expect(css).not.toMatch(/\[data-theme="dark"\]/);
    expect(css).toMatch(/color-scheme:\s*light\s+dark\s*;/);

    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    expect(rootMatch).not.toBeNull();
    const lightDeclarations = extractCssDeclarations(rootMatch?.[1] ?? "");

    const darkBlock = findMediaBlock(css, "(prefers-color-scheme: dark)");
    const darkRootMatch = darkBlock.match(/:root\s*\{([\s\S]*?)\}/);
    expect(darkRootMatch).not.toBeNull();
    const darkDeclarations = extractCssDeclarations(darkRootMatch?.[1] ?? "");

    const missingDarkRoles = Array.from(lightDeclarations.keys()).filter(
      (key) =>
        ((key.startsWith("--color-") && !key.startsWith("--color-brand-")) ||
          key.startsWith("--gradient-frame-")) &&
        !darkDeclarations.has(key)
    );

    expect(missingDarkRoles).toEqual([]);
  });

  it("Meets at least 3:1 UI border contrast for dark --color-border-control against background and surface", () => {
    const css = readFileSync(tokensPath, "utf8");
    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    const lightDeclarations = extractCssDeclarations(rootMatch?.[1] ?? "");
    const darkBlock = findMediaBlock(css, "(prefers-color-scheme: dark)");
    const darkRootMatch = darkBlock.match(/:root\s*\{([\s\S]*?)\}/);
    const darkDeclarations = new Map(lightDeclarations);
    for (const [key, value] of extractCssDeclarations(darkRootMatch?.[1] ?? "")) {
      darkDeclarations.set(key, value);
    }

    const borderControl = resolveCssVar(
      darkDeclarations.get("--color-border-control") ?? "",
      darkDeclarations
    );
    const background = resolveCssVar(
      darkDeclarations.get("--color-background") ?? "",
      darkDeclarations
    );
    const surface = resolveCssVar(
      darkDeclarations.get("--color-surface") ?? "",
      darkDeclarations
    );

    expect(contrastRatio(borderControl, background)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(borderControl, surface)).toBeGreaterThanOrEqual(3);
  });

  it("Keeps dark --color-outline-variant close to light-mode ratios and not below #47526D", () => {
    const css = readFileSync(tokensPath, "utf8");
    const json = JSON.parse(readFileSync(jsonPath, "utf8")) as {
      colors: { themes: { dark: { outlineVariant: string } } };
    };

    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    const lightDeclarations = extractCssDeclarations(rootMatch?.[1] ?? "");
    const darkBlock = findMediaBlock(css, "(prefers-color-scheme: dark)");
    const darkRootMatch = darkBlock.match(/:root\s*\{([\s\S]*?)\}/);
    const darkDeclarations = new Map(lightDeclarations);
    for (const [key, value] of extractCssDeclarations(darkRootMatch?.[1] ?? "")) {
      darkDeclarations.set(key, value);
    }

    const lightOutlineVariant = resolveCssVar(
      lightDeclarations.get("--color-outline-variant") ?? "",
      lightDeclarations
    );
    const lightBackground = resolveCssVar(
      lightDeclarations.get("--color-background") ?? "",
      lightDeclarations
    );
    const lightSurface = resolveCssVar(
      lightDeclarations.get("--color-surface") ?? "",
      lightDeclarations
    );

    const outlineVariant = resolveCssVar(
      darkDeclarations.get("--color-outline-variant") ?? "",
      darkDeclarations
    );
    const background = resolveCssVar(
      darkDeclarations.get("--color-background") ?? "",
      darkDeclarations
    );
    const surface = resolveCssVar(
      darkDeclarations.get("--color-surface") ?? "",
      darkDeclarations
    );

    expect(outlineVariant.toUpperCase()).toBe(
      json.colors.themes.dark.outlineVariant.toUpperCase()
    );

    const lightBgRatio = contrastRatio(lightOutlineVariant, lightBackground);
    const lightSurfaceRatio = contrastRatio(lightOutlineVariant, lightSurface);
    const darkBgRatio = contrastRatio(outlineVariant, background);
    const darkSurfaceRatio = contrastRatio(outlineVariant, surface);

    expect(darkBgRatio).toBeGreaterThanOrEqual(contrastRatio("#47526D", background) - 1e-6);
    expect(darkSurfaceRatio).toBeGreaterThanOrEqual(contrastRatio("#47526D", surface) - 1e-6);
    expect(darkBgRatio - lightBgRatio).toBeLessThanOrEqual(1);
    expect(darkSurfaceRatio - lightSurfaceRatio).toBeLessThanOrEqual(0.6);
  });

  it("Includes prefers-contrast, prefers-reduced-transparency, and forced-colors rules in tokens.css", () => {
    const css = readFileSync(tokensPath, "utf8");

    const lightContrast = findMediaBlock(css, "(prefers-contrast: more)");
    const darkContrast = findMediaBlock(
      css,
      "(prefers-color-scheme: dark) and (prefers-contrast: more)"
    );
    for (const block of [lightContrast, darkContrast]) {
      expect(block).toContain("--color-outline:");
      expect(block).toContain("--color-outline-variant:");
      expect(block).toContain("--color-border-control:");
      expect(block).toContain("--color-on-background:");
      expect(block).toContain("--color-on-surface:");
      expect(block).toContain("--color-on-surface-variant:");
    }

    const reducedTransparency = findMediaBlock(
      css,
      "(prefers-reduced-transparency: reduce)"
    );
    expect(reducedTransparency).toContain("--glass-card-bg:");

    const forcedColors = findMediaBlock(css, "(forced-colors: active)");
    expect(forcedColors).toContain("--focus-ring-color:");
  });

  it("Uses no hardcoded hex or rgb/hsl color literals in CSS or TSX/TS files outside tokens.css", () => {
    const srcRoot = resolve(process.cwd(), "src");
    const files = collectSourceFiles(srcRoot).filter(
      (filePath) => filePath !== tokensPath
    );

    const violations: string[] = [];
    for (const filePath of files) {
      const content = readFileSync(filePath, "utf8");
      if (
        /#[0-9a-fA-F]{3,8}\b/.test(content) ||
        /\b(?:rgba?|hsla?)\s*\(/i.test(content)
      ) {
        violations.push(filePath);
      }
    }

    expect(violations).toEqual([]);
  });
});

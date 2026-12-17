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

  it.each(["light", "dark"])("Keeps auth frame text readable and its focus ring visible in %s mode", (mode) => {
    const css = readFileSync(tokensPath, "utf8");
    const root = extractCssDeclarations(css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "");
    const declarations = new Map(root);
    if (mode === "dark") {
      for (const [key, value] of extractCssDeclarations(findMediaBlock(css, "(prefers-color-scheme: dark)"))) {
        declarations.set(key, value);
      }
    }
    const color = (name: string) => resolveCssVar(`var(${name})`, declarations);
    expect(root.has("--color-brand-soft-white")).toBe(false);
    for (const name of ["--color-brand-auth-frame", "--color-brand-auth-link", "--color-brand-auth-question"]) {
      expect(root.has(name)).toBe(true);
      expect(Array.from(css.matchAll(new RegExp(`${name}\\s*:`, "g")))).toHaveLength(1);
    }
    const frame = color("--color-brand-auth-frame");
    expect(frame).toBe(color("--primitive-primary-90"));
    expect(color("--color-brand-auth-question")).toBe(color("--primitive-neutral-variant-40"));
    expect(contrastRatio(color("--color-brand-auth-link"), frame)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(color("--color-brand-auth-question"), frame)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(color("--color-brand-button-hover-label"), frame)).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["light", []],
    ["dark", ["(prefers-color-scheme: dark)"]],
    ["light high contrast", ["(prefers-contrast: more)"]],
    ["dark high contrast", ["(prefers-color-scheme: dark)", "(prefers-color-scheme: dark) and (prefers-contrast: more)"]],
  ] as const)("keeps tertiary resting, hover and focus text above seven to one in %s", (mode, queries) => {
    const css = readFileSync(tokensPath, "utf8");
    const reference = JSON.parse(readFileSync(jsonPath, "utf8")).buttons.tertiary as {
      tokens: Record<string, string>;
      darkTokens: Record<string, string>;
    };
    const root = extractCssDeclarations(css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "");
    const dark = extractCssDeclarations(findMediaBlock(css, "(prefers-color-scheme: dark)"));
    for (const [expected, declarations] of [[reference.tokens, root], [reference.darkTokens, dark]] as const) {
      for (const [name, value] of Object.entries(expected)) {
        expect(declarations.get(name), name).toBe(value);
        expect(value).toMatch(/^var\(--primitive-neutral-(?:variant-)?\d+\)$/);
      }
    }
    const declarations = new Map(root);
    for (const query of queries) {
      for (const [key, value] of extractCssDeclarations(findMediaBlock(css, query))) declarations.set(key, value);
    }
    const color = (name: string) => resolveCssVar(`var(${name})`, declarations);
    const text = color("--color-button-tertiary-text");
    const resting = contrastRatio(text, color("--color-button-tertiary-background"));
    expect(resting).toBeGreaterThanOrEqual(7);
    expect(color("--color-button-tertiary-background")).toBe(color(mode.startsWith("dark") ? "--primitive-neutral-20" : "--primitive-neutral-95"));
    expect(contrastRatio(text, color("--color-button-tertiary-hover-background"))).toBeGreaterThanOrEqual(7);
  });

  it("shares secondary typography and padding with the reusable borderless tertiary button and guards disabled hover", () => {
    const css = readFileSync(resolve("src/app/auth/auth.module.css"), "utf8");
    const block = (name: string) => css.match(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    const secondary = block("secondaryButton");
    const tertiary = block("tertiaryButton");
    for (const property of ["padding", "border-radius", "font-family", "font-size", "font-weight", "line-height", "letter-spacing"]) {
      const declaration = (body: string) => body.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+);`))?.[1];
      expect(declaration(tertiary), property).toBe(declaration(secondary));
    }
    expect(tertiary).toContain("border: none");
    expect(tertiary).toContain("background-color: var(--color-button-tertiary-background)");
    expect(tertiary).toContain("color: var(--color-button-tertiary-text)");
    expect(css).toMatch(/\.tertiaryButton:hover:not\(:disabled\),\s*\.tertiaryButton:focus-visible:not\(:disabled\)\s*\{\s*background-color: var\(--color-button-tertiary-hover-background\)/);
    expect(css).toMatch(/\.tertiaryButton:disabled\s*\{[^}]*opacity: var\(--opacity-disabled\);[^}]*cursor: not-allowed;/);
    expect(css).toMatch(/\.tertiaryButton:focus-visible\s*\{[^}]*outline: var\(--focus-ring-width\) solid var\(--focus-ring-color\);[^}]*outline-offset: var\(--focus-ring-offset\);/);
    const reducedMotion = findMediaBlock(css, "(prefers-reduced-motion: reduce)");
    expect(reducedMotion).toContain(".tertiaryButton");
    expect(reducedMotion).toContain("transition: none");
    expect(reducedMotion).toContain("transform: none");
    const forced = findMediaBlock(css, "(forced-colors: active)");
    // The tertiary class has its own system-color block before the existing auth overrides.
    expect(forced).toContain(".tertiaryButton");
    expect(forced).toContain("background-color: ButtonFace");
    expect(forced).toContain("color: ButtonText");
  });

  it("Keeps the auth token additions and their device overrides in sync with JSON", () => {
    const css = readFileSync(tokensPath, "utf8");
    const reference = JSON.parse(readFileSync(jsonPath, "utf8")).auth as {
      tokens: Record<string, string>;
      darkTokens: Record<string, string>;
      highContrastTokens: Record<string, string>;
    };
    const root = extractCssDeclarations(css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "");
    for (const [name, value] of Object.entries(reference.tokens)) {
      expect(root.get(name), name).toBe(value);
    }
    for (const [query, expected] of [
      ["(prefers-color-scheme: dark)", reference.darkTokens],
      ["(prefers-contrast: more)", reference.highContrastTokens],
      ["(prefers-color-scheme: dark) and (prefers-contrast: more)", reference.highContrastTokens],
    ] as const) {
      const declarations = extractCssDeclarations(findMediaBlock(css, query));
      for (const [name, value] of Object.entries(expected)) {
        expect(declarations.get(name), name).toBe(value);
      }
    }
  });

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

  it("Defines all fixed marketing button colors once in root and never overrides them in any media block", () => {
    const css = readFileSync(tokensPath, "utf8");
    const root = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    const declarations = extractCssDeclarations(root);
    for (const name of [
      "--color-brand-button-background",
      "--color-brand-button-label",
      "--color-brand-button-hover-fill",
      "--color-brand-button-hover-label",
    ]) {
      expect(declarations.has(name)).toBe(true);
      expect(Array.from(css.matchAll(new RegExp(`${name}\\s*:`, "g")))).toHaveLength(1);
      expect(css.slice(css.indexOf("@media"))).not.toContain(name);
    }
    expect(declarations.get("--color-brand-button-background")).toBe(
      "var(--color-brand-primary)"
    );
    expect(declarations.get("--color-brand-button-label")).toBe(
      "var(--color-brand-white)"
    );
    expect(resolveCssVar("var(--color-brand-primary)", declarations)).toBe(
      resolveCssVar("var(--color-primary)", declarations)
    );
  });

  it("Uses fixed primary blue primitives for the shared button hover colors and keeps their JSON references in sync", () => {
    const css = readFileSync(tokensPath, "utf8");
    const lightRoot = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    const declarations = extractCssDeclarations(lightRoot);
    const darkBlock = findMediaBlock(css, "(prefers-color-scheme: dark)");
    const json = JSON.parse(readFileSync(jsonPath, "utf8")) as {
      colors: { brand: Record<string, { lockedTo?: string }> };
    };

    expect(declarations.get("--color-brand-button-hover-fill")).toBe(
      "var(--primitive-primary-70)"
    );
    expect(declarations.get("--color-brand-button-hover-label")).toBe(
      "var(--primitive-primary-10)"
    );
    expect(darkBlock).not.toContain("--color-brand-button-hover-");
    expect(css).not.toContain("--color-brand-deep-navy");
    expect(json.colors.brand.buttonBackground?.lockedTo).toBe("colors.brand.primary");
    expect(json.colors.brand.buttonLabel?.lockedTo).toBe("colors.brand.white");
    expect(json.colors.brand.buttonHoverFill?.lockedTo).toBe(
      "colors.palettes.primary.tones.70"
    );
    expect(json.colors.brand.buttonHoverLabel?.lockedTo).toBe(
      "colors.palettes.primary.tones.10"
    );
    expect(json.colors.brand).not.toHaveProperty("deepNavy");
  });

  it.each(["light", "dark"])(
    "Meets 4.5:1 contrast for the resting and hover CTA labels in %s mode",
    (mode) => {
      const css = readFileSync(tokensPath, "utf8");
      const lightRoot = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
      const declarations = extractCssDeclarations(lightRoot);
      const lightDeclarations = new Map(declarations);
      if (mode === "dark") {
        const darkBlock = findMediaBlock(css, "(prefers-color-scheme: dark)");
        for (const [name, value] of extractCssDeclarations(darkBlock)) {
          declarations.set(name, value);
        }
      }
      const color = (name: string) =>
        resolveCssVar(declarations.get(name) ?? "", declarations);

      expect(
        contrastRatio(color("--color-brand-button-label"), color("--color-brand-button-background"))
      ).toBeGreaterThanOrEqual(4.5);
      expect(color("--color-brand-button-background")).toBe(
        resolveCssVar("var(--color-primary)", lightDeclarations)
      );
      expect(color("--color-brand-button-label")).toBe(color("--color-brand-white"));
      expect(
        contrastRatio(color("--color-brand-primary"), color("--color-brand-white"))
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(
          color("--color-brand-button-hover-label"),
          color("--color-brand-button-hover-fill")
        )
      ).toBeGreaterThanOrEqual(4.5);
    }
  );

  it.each(["light", "dark"])("Meets 4.5:1 contrast for legal view body text in %s mode", (mode) => {
    const css = readFileSync(tokensPath, "utf8");
    const root = css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    const declarations = extractCssDeclarations(root);
    if (mode === "dark") {
      for (const [name, value] of extractCssDeclarations(findMediaBlock(css, "(prefers-color-scheme: dark)"))) {
        declarations.set(name, value);
      }
    }
    expect(contrastRatio(
      resolveCssVar("var(--color-on-surface-variant)", declarations),
      resolveCssVar("var(--color-surface)", declarations)
    )).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["light", "dark"])(
    "Meets 4.5:1 contrast for legal pills and nav hover links in %s mode",
    (mode) => {
      const css = readFileSync(tokensPath, "utf8");
      const declarations = extractCssDeclarations(
        css.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? ""
      );
      if (mode === "dark") {
        for (const [name, value] of extractCssDeclarations(
          findMediaBlock(css, "(prefers-color-scheme: dark)")
        )) {
          declarations.set(name, value);
        }
      }
      const color = (name: string) =>
        resolveCssVar(declarations.get(name) ?? "", declarations);
      expect(
        contrastRatio(
          color("--color-on-secondary-container"),
          color("--color-secondary-container")
        )
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(color("--color-primary"), color("--color-background"))
      ).toBeGreaterThanOrEqual(4.5);
    }
  );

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

  it("Uses no hardcoded hex or rgb/hsl color literals in CSS or TSX/TS files outside tokens.css and email theme", () => {
    const srcRoot = resolve(process.cwd(), "src");
    const emailThemePath = resolve(process.cwd(), "src/server/email/theme.ts");
    const files = collectSourceFiles(srcRoot).filter(
      (filePath) => filePath !== tokensPath && filePath !== emailThemePath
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


describe("Complete reference for the updated type families", () => {
  it("syncs typography, frame spacing, radius and motion references with CSS", () => {
    const css=readFileSync(resolve("src/styles/tokens.css"),"utf8");
    const root=extractCssDeclarations(css.split("@media")[0]!);
    const reference=JSON.parse(readFileSync(resolve("design-tokens.tokens.json"),"utf8"));
    for(const [styles,keys] of [[reference.typography.styles,["displayLarge","headlineSmall"]],[reference.typography.emphasizedStyles,["headlineMediumEmphasized","headlineSmallEmphasized"]]] as const) {
      for(const key of keys) {
        const prefix="--type-"+key.replace(/[A-Z]/g,character=>"-"+character.toLowerCase());
        const value=(suffix:string)=>parseFloat(resolveCssVar(root.get(prefix+suffix)!,root));
        expect(styles[key].fontSize).toBe(value("-font-size")*16);
        expect(styles[key].fontWeight).toBe(value("-font-weight"));
        expect(styles[key].lineHeight).toBeCloseTo(value("-font-size")*16*value("-line-height"),3);
      }
    }
    expect(reference.spacing.semantic["space/frame/padding"]).toBe(20);
    expect(reference.spacing.semantic["space/frame/padding-large"]).toBe(40);
    for(const family of ["borderRadius","motion"]) {
      expect(reference.pending[family].status).toBe("implemented");
      for(const [name,value] of Object.entries(reference.pending[family].tokens)) expect(root.get(name)).toBe(value);
    }
  });
});

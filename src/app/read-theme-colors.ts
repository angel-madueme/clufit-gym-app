import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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

function findMediaBlock(css: string, mediaQuery: string): string {
  const escaped = mediaQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startMatch = css.match(new RegExp(`@media\\s*${escaped}\\s*\\{`));
  if (!startMatch || startMatch.index === undefined) {
    throw new Error(`Missing @media ${mediaQuery} block in src/styles/tokens.css`);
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

  throw new Error(`Unclosed @media ${mediaQuery} block in src/styles/tokens.css`);
}

export function readBackgroundThemeColors(): {
  light: string;
  dark: string;
} {
  const css = readFileSync(
    resolve(process.cwd(), "src/styles/tokens.css"),
    "utf8"
  );

  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  if (!rootMatch?.[1]) {
    throw new Error("Missing :root block in src/styles/tokens.css");
  }

  const lightDeclarations = extractCssDeclarations(rootMatch[1]);
  const darkBlock = findMediaBlock(css, "(prefers-color-scheme: dark)");
  const darkRootMatch = darkBlock.match(/:root\s*\{([\s\S]*?)\}/);
  if (!darkRootMatch?.[1]) {
    throw new Error("Missing dark :root block in src/styles/tokens.css");
  }

  const darkDeclarations = new Map(lightDeclarations);
  for (const [name, value] of extractCssDeclarations(darkRootMatch[1])) {
    darkDeclarations.set(name, value);
  }

  const lightBg = resolveCssVar(
    lightDeclarations.get("--color-background") ?? "",
    lightDeclarations
  );
  const darkBg = resolveCssVar(
    darkDeclarations.get("--color-background") ?? "",
    darkDeclarations
  );

  if (!lightBg || !darkBg) {
    throw new Error("Unable to resolve light/dark --color-background from tokens.css");
  }

  return { light: lightBg, dark: darkBg };
}

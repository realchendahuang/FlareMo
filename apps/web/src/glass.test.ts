// node:fs is type-available under the app tsconfig and runs only in vitest's
// node runtime; this contract test reads sibling stylesheets and primitives.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const srcDir = new URL(".", import.meta.url);
const readSrc = (rel: string) => readFileSync(new URL(rel, srcDir), "utf8");

const indexCss = readSrc("./index.css");
const toneCss = readSrc("./styles/tone.css");

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walkSourceFiles(full, out);
      continue;
    }
    if (
      /\.(ts|tsx|css)$/.test(entry) &&
      !entry.includes(".test.") &&
      !full.endsWith("/styles/tone.css")
    ) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Tone UI (TN-BRAND-111) CSS glass material contract.
 *
 * Glass is restricted strictly to floating overlays (`.tone-glass-floating`),
 * chrome/sticky bars (`.tone-glass-bar`), and active switch capsules
 * (`.tone-glass-pill-active`). Routine cards and sidebars stay solid opaque
 * paper surfaces, `.paper` composes its top highlight via `--tw-inset-shadow`,
 * and reduced-transparency / kill-switch overrides fall back cleanly to
 * `--tone-bg-popover`.
 */
describe("Tone UI glass material contract", () => {
  it("defines solid popover fallbacks for floating and bar glass in tone.css", () => {
    expect(toneCss).toMatch(
      /\.tone-glass-bar\s*\{[^}]*background-color:\s*var\(--tone-bg-popover\)/,
    );
    expect(toneCss).toMatch(
      /\.tone-glass-floating\s*\{[^}]*background-color:\s*var\(--tone-bg-popover\)/,
    );
  });

  it("bans retired vessel glass and raw backdrop-blur utilities across app source", () => {
    const files = walkSourceFiles(srcDir.pathname);
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      if (/\btone-glass-vessel\b|\bbackdrop-blur(?:-|\b)/.test(text)) {
        offenders.push(file.slice(srcDir.pathname.length));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps routine card and sidebar surfaces opaque without glass classes", () => {
    const card = readSrc("./components/ui/card.tsx");
    const sidebar = readSrc("./components/workspace/workspace-sidebar.tsx");
    for (const source of [card, sidebar]) {
      expect(source).not.toMatch(/tone-glass-|backdrop-blur/);
    }
  });

  it("applies .tone-glass-floating to overlay primitives and toasts", () => {
    const overlayFiles = [
      "./components/ui/dialog.tsx",
      "./components/ui/alert-dialog.tsx",
      "./components/ui/sheet.tsx",
      "./components/ui/dropdown-menu.tsx",
      "./components/ui/sonner.tsx",
    ];
    for (const rel of overlayFiles) {
      expect(readSrc(rel)).toContain("tone-glass-floating");
    }
  });

  it("degrades glass to solid popover surface under reduced transparency", () => {
    const start = indexCss.indexOf("prefers-reduced-transparency: reduce");
    expect(start).toBeGreaterThan(-1);
    const block = indexCss.slice(start, start + 360);
    expect(block).toContain(".tone-glass-floating");
    expect(block).toContain(".tone-glass-bar");
    expect(block).toContain("var(--tone-bg-popover)");
    expect(block).toContain("-webkit-backdrop-filter: none;");
    expect(block).toContain("backdrop-filter: none;");
    expect(block).toMatch(
      /\.tone-glass-floating::before\s*\{\s*display:\s*none;/,
    );
  });

  it("wires both data-glass=off and data-tone-surface=solid kill switches", () => {
    expect(indexCss).toMatch(
      /:root\[data-glass="off"\]\s+:is\(\.tone-glass-floating,\s*\.tone-glass-bar\)/,
    );
    expect(indexCss).toMatch(
      /:root\[data-tone-surface="solid"\]\s+:is\(\.tone-glass-floating,\s*\.tone-glass-bar\)/,
    );
    expect(indexCss).toMatch(
      /:root\[data-glass="off"\]\s+\.tone-glass-floating::before/,
    );
    expect(indexCss).toMatch(
      /:root\[data-tone-surface="solid"\]\s+\.tone-glass-floating::before/,
    );
  });

  it("composes the .paper lit edge via --tw-inset-shadow instead of overriding box-shadow", () => {
    const match = indexCss.match(/\.paper\s*\{([^}]*)\}/);
    expect(match).not.toBeNull();
    const body = match?.[1] ?? "";
    expect(body).toContain("--tw-inset-shadow: var(--paper-edge);");
    expect(body).not.toMatch(/(?:^|[;\s])box-shadow\s*:/);
  });
});

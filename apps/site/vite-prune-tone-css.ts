import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const TONE_CLASS_RE = /(?<![a-zA-Z0-9_-])tone-[a-zA-Z0-9_-]+(?![a-zA-Z0-9_-])/g;
const SELECTOR_TONE_RE = /\.(tone-[a-zA-Z0-9_-]+)/g;
const FUNCTIONAL_PSEUDO_RE = /:(?:is|where|not|has)\(/;

/**
 * Collects every `tone-*` class token referenced across app source files
 * (excluding `tone.css` itself and test files) plus `index.html`.
 */
export function collectUsedToneClasses(
  rootDir: string,
  extraSafelist: readonly string[] = [],
): Set<string> {
  const used = new Set<string>(extraSafelist);
  const srcDir = path.join(rootDir, "src");
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (
        !/\.(ts|tsx|css|html)$/.test(entry.name) ||
        entry.name.includes(".test.") ||
        full.endsWith(`${path.sep}styles${path.sep}tone.css`)
      ) {
        continue;
      }
      const text = readFileSync(full, "utf8");
      for (const match of text.matchAll(TONE_CLASS_RE)) {
        used.add(match[0]);
      }
    }
  };
  if (existsSync(srcDir)) walk(srcDir);
  const indexHtml = path.join(rootDir, "index.html");
  if (existsSync(indexHtml)) {
    for (const match of readFileSync(indexHtml, "utf8").matchAll(
      TONE_CLASS_RE,
    )) {
      used.add(match[0]);
    }
  }
  return used;
}

function splitTopLevelCommas(selectorList: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  for (const ch of selectorList) {
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

function shouldKeepSelector(
  selector: string,
  usedClasses: ReadonlySet<string>,
): boolean {
  const classes = [...selector.matchAll(SELECTOR_TONE_RE)].map((m) => m[1]);
  if (classes.length === 0) return true;
  // Functional pseudo-classes like :not(.tone-x) or :is(.tone-a, .tone-b) can
  // match even when some listed classes are absent; keep if any referenced
  // .tone-* class is used (or if every .tone-* sits exclusively inside :not()).
  if (FUNCTIONAL_PSEUDO_RE.test(selector)) {
    const outsideNot = selector.replace(/:not\([^)]*\)/g, "");
    const outsideClasses = [...outsideNot.matchAll(SELECTOR_TONE_RE)].map(
      (m) => m[1],
    );
    if (outsideClasses.length === 0) return true;
    return outsideClasses.some((cls) => usedClasses.has(cls));
  }
  return classes.every((cls) => usedClasses.has(cls));
}

/**
 * Strips unreferenced `.tone-*` component/utility rules from `tone.css` while
 * preserving 100% of `@layer tone.tokens`, `@keyframes`, `@property`,
 * `:root`/`.dark`/element/attribute rules, and all used `.tone-*` rules.
 */
export function pruneToneCss(
  css: string,
  usedClasses: ReadonlySet<string>,
): string {
  const filterBlock = (src: string, preserveAll: boolean): string => {
    let out = "";
    let pos = 0;
    const len = src.length;

    while (pos < len) {
      if (/\s/.test(src[pos])) {
        out += src[pos++];
        continue;
      }
      if (src[pos] === "/" && src[pos + 1] === "*") {
        const end = src.indexOf("*/", pos + 2);
        pos = end === -1 ? len : end + 2;
        continue;
      }

      const start = pos;
      let parenDepth = 0;
      let inString: string | null = null;
      while (pos < len) {
        const ch = src[pos];
        if (ch === "\\") {
          pos += 2;
          continue;
        }
        if (inString) {
          if (ch === inString) inString = null;
          pos += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          inString = ch;
          pos += 1;
          continue;
        }
        if (ch === "(") parenDepth += 1;
        else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
        else if (parenDepth === 0 && (ch === "{" || ch === ";")) break;
        pos += 1;
      }

      if (pos >= len) {
        out += src.slice(start);
        break;
      }

      const prelude = src.slice(start, pos).trim();
      if (src[pos] === ";") {
        out += src.slice(start, pos + 1);
        pos += 1;
        continue;
      }

      const braceStart = pos;
      let braceDepth = 0;
      inString = null;
      while (pos < len) {
        const ch = src[pos];
        if (ch === "\\") {
          pos += 2;
          continue;
        }
        if (inString) {
          if (ch === inString) inString = null;
          pos += 1;
          continue;
        }
        if (ch === "/" && src[pos + 1] === "*") {
          const end = src.indexOf("*/", pos + 2);
          pos = end === -1 ? len : end + 2;
          continue;
        }
        if (ch === '"' || ch === "'") {
          inString = ch;
          pos += 1;
          continue;
        }
        if (ch === "{") braceDepth += 1;
        else if (ch === "}") {
          braceDepth -= 1;
          if (braceDepth === 0) {
            pos += 1;
            break;
          }
        }
        pos += 1;
      }

      const body = src.slice(braceStart + 1, pos - 1);

      if (preserveAll) {
        out += `${prelude}{${body}}`;
        continue;
      }

      if (
        prelude.startsWith("@layer ") ||
        prelude.startsWith("@media") ||
        prelude.startsWith("@supports") ||
        prelude.startsWith("@container") ||
        prelude.startsWith("@scope") ||
        prelude.startsWith("@starting-style")
      ) {
        const keepAllInside = /^@layer\s+tone\.tokens\b/.test(prelude);
        const inner = filterBlock(body, keepAllInside);
        if (inner.trim()) {
          out += `${prelude}{${inner}}`;
        }
      } else if (prelude.startsWith("@")) {
        out += `${prelude}{${body}}`;
      } else {
        const kept = splitTopLevelCommas(prelude).filter((sel) =>
          shouldKeepSelector(sel, usedClasses),
        );
        if (kept.length > 0) {
          out += `${kept.join(",")}{${body}}`;
        }
      }
    }

    return out;
  };

  return filterBlock(css, false);
}

/**
 * Vite build-time plugin that tree-shakes unused `.tone-*` component rules from
 * `styles/tone.css` while keeping the source stylesheet intact for Tone UI
 * contract tests and native theme generation.
 */
export function pruneToneCssPlugin(
  rootDir: string,
  extraSafelist: readonly string[] = [],
): Plugin {
  let usedClasses: Set<string> | null = null;
  return {
    name: "flaremo-prune-tone-css",
    apply: "build",
    enforce: "post",
    buildStart() {
      usedClasses = collectUsedToneClasses(rootDir, extraSafelist);
    },
    generateBundle(_options, bundle) {
      const used =
        usedClasses ?? collectUsedToneClasses(rootDir, extraSafelist);
      for (const item of Object.values(bundle)) {
        if (item.type !== "asset" || !item.fileName.endsWith(".css")) continue;
        const source =
          typeof item.source === "string"
            ? item.source
            : Buffer.from(item.source).toString("utf8");
        if (!source.includes(".tone-")) continue;
        item.source = pruneToneCss(source, used);
      }
    },
  };
}

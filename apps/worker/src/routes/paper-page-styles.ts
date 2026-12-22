/**
 * Tone UI (TN-BRAND-111) styles for Worker-rendered standalone public pages
 * (`/share/:token`, `/article/:slug`, and their 404 unavailable pages).
 *
 * These documents are zero-JS and never load the SPA stylesheet, so the core
 * Radix Sand × Pure Ink tokens and reading typography live here as plain CSS
 * strings (with zero external font hotlinking).
 */

/** Theme colors repeated in `<meta name="theme-color">` (Tone UI Radix Sand). */
export const PAPER_THEME_COLOR = { light: "#f7f7f5", dark: "#111110" } as const;

const TONE_DARK_PRIMARY_TOKENS = `
  --tone-bg: ${PAPER_THEME_COLOR.dark};
  --tone-bg-surface: #191918;
  --tone-bg-subtle: #141413;
  --tone-bg-elevated: #222220;
  --tone-ink: #f0f0ec;
  --tone-ink-secondary: #d2d0c9;
  --tone-ink-muted: #b3b1a9;
  --tone-ink-faint: #929088;
  --tone-border: #252522;
  --tone-border-strong: #3b3b37;
  --tone-border-control: #696760;
  --tone-primary: #f0f0ec;
  --tone-ink-on-primary: #111110;
  --tone-ring: #f0f0ec;
  --tone-shadow-border: 0 0 0 1px rgba(240, 240, 236, 0.075);
  --tone-shadow-card: 0 1px 2px rgba(0, 0, 0, 0.36), 0 6px 16px -6px rgba(0, 0, 0, 0.48);
  --tone-specular-top: inset 0 1px 0 rgba(255, 255, 255, 0.055);
`;

const TONE_DARK_ACCENT_TOKENS = `
  --tone-accent: #eeeeec;
  --tone-accent-ink: #eeeeec;
  --tone-accent-soft: rgba(238, 238, 236, 0.14);
  --tone-ink-on-accent: #111110;
`;

const TONE_LIGHT_PRIMARY_TOKENS = `
  color-scheme: light dark;
  --tone-bg: ${PAPER_THEME_COLOR.light};
  --tone-bg-surface: #ffffff;
  --tone-bg-subtle: #f2f2ef;
  --tone-bg-elevated: #ffffff;
  --tone-ink: #1a1a17;
  --tone-ink-secondary: #383733;
  --tone-ink-muted: #504f4a;
  --tone-ink-faint: #63625d;
  --tone-border: #e6e6e1;
  --tone-border-strong: #cfcfc8;
  --tone-border-control: #8f8d86;
  --tone-primary: #1a1a17;
  --tone-ink-on-primary: #fdfdfc;
  --tone-ring: #1a1a17;
  --tone-radius-sm: 6px;
  --tone-radius-md: 10px;
  --tone-radius-lg: 16px;
  --tone-radius-xl: 22px;
  --tone-radius-pill: 9999px;
  --tone-corner-shape: superellipse(1.75);
  --tone-shadow-border: 0 0 0 1px rgba(26, 26, 23, 0.068);
  --tone-shadow-card: 0 1px 2px rgba(26, 26, 23, 0.045), 0 4px 12px -4px rgba(26, 26, 23, 0.06);
  --tone-shadow-focus: 0 0 0 2px var(--tone-bg-surface), 0 0 0 4px var(--tone-ring);
  --tone-specular-top: none;
  --tone-dur-micro: 110ms;
  --tone-dur-control: 160ms;
  --tone-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --tone-tracking-display: -0.024em;
  --tone-tracking-heading: -0.015em;
  --tone-tracking-body: -0.004em;
  --sans-cjk: "MiSans", "HarmonyOS Sans SC", "OPPO Sans 4.0", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", "Microsoft YaHei";
  --tone-font-sans: "Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", var(--sans-cjk), system-ui, sans-serif;
  --tone-font-mono: "IBM Plex Mono", ui-monospace, "SF Mono", SFMono-Regular, Menlo, var(--sans-cjk), monospace;
`;

const TONE_LIGHT_ACCENT_TOKENS = `
  --tone-accent: #1a1a17;
  --tone-accent-ink: #1a1a17;
  --tone-accent-soft: #eeeeea;
  --tone-ink-on-accent: #fdfdfc;
`;

export const PAPER_TOKENS = [
  `:root {\n${TONE_LIGHT_PRIMARY_TOKENS}${TONE_LIGHT_ACCENT_TOKENS}}`,
  `@media (prefers-color-scheme: dark) {\n  :root:not(.light):not([data-theme="light"]):not([data-tone-mode="light"]) {\n${TONE_DARK_PRIMARY_TOKENS}${TONE_DARK_ACCENT_TOKENS}  }\n}`,
  `:root.dark, :root[data-theme="dark"], :root[data-tone-mode="dark"] {\n${TONE_DARK_PRIMARY_TOKENS}${TONE_DARK_ACCENT_TOKENS}}`,
  `
* { box-sizing: border-box; }
/* Han sans fallbacks follow <html lang> (see detectShareLang) so each script
   gets its native CJK glyph forms; Chinese chrome re-scopes with :lang(zh). */
:root:lang(ja) {
  --sans-cjk: "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, "Noto Sans JP", "PingFang SC";
}
:root:lang(ko) {
  --sans-cjk: "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", "PingFang SC";
}
:lang(zh) {
  --sans-cjk: "MiSans", "HarmonyOS Sans SC", "OPPO Sans 4.0", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", "Microsoft YaHei";
}
:is(:lang(zh), :lang(ja), :lang(ko), [dir="rtl"]) {
  --tone-tracking-display: 0em;
  --tone-tracking-heading: 0em;
  --tone-tracking-body: 0em;
}
html {
  background: var(--tone-bg);
  text-autospace: normal;
  text-spacing-trim: normal;
}
body {
  margin: 0;
  min-height: 100svh;
  background: var(--tone-bg);
  color: var(--tone-ink);
  font: 400 15px/1.75 var(--tone-font-sans);
  letter-spacing: var(--tone-tracking-body);
  font-kerning: normal;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
::selection { background: var(--tone-accent-soft); color: var(--tone-ink); }
.ui { font-family: var(--tone-font-sans); }
:is(a, button, audio, summary, [tabindex]):focus-visible {
  outline: none;
  box-shadow: var(--tone-shadow-focus);
  border-radius: var(--tone-radius-sm);
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
`,
].join("\n");

const PAPER_CHECKBOX_STYLES = `
/* Drawn task checkboxes keep consistent high-contrast Tone UI geometry across browsers. */
article li input[type=checkbox] {
  appearance: none;
  width: 15px;
  height: 15px;
  margin: 0;
  margin-inline-end: .4em;
  vertical-align: -.15em;
  border: 1.5px solid var(--tone-border-control);
  border-radius: 4px;
  background: transparent;
  display: inline-grid;
  place-content: center;
}
article li input[type=checkbox]:checked {
  border-color: var(--tone-primary);
  background: var(--tone-primary);
}
article li input[type=checkbox]:checked::after {
  content: "";
  width: 4px;
  height: 8px;
  margin-top: -1.5px;
  border: solid var(--tone-ink-on-primary);
  border-width: 0 1.75px 1.75px 0;
  transform: rotate(45deg);
}
article li:has(> input[type=checkbox]:checked) { color: var(--tone-ink-muted); }
`;

export const PAPER_PAGE_STYLES = `${PAPER_TOKENS}
.desk { padding: clamp(1rem, 5vw, 4rem) clamp(.75rem, 4vw, 2rem) 3rem; }
.sheet {
  position: relative;
  max-width: 42rem;
  margin: 0 auto;
  padding: clamp(1.75rem, 5vw, 3.5rem) clamp(1.25rem, 5vw, 3.5rem) clamp(2rem, 5vw, 3rem);
  background: var(--tone-bg-surface);
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  box-shadow: var(--tone-shadow-border), var(--tone-specular-top), var(--tone-shadow-card);
}
.masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: clamp(1.5rem, 4vw, 2.25rem);
  font-size: 13px;
  line-height: 1.4;
  color: var(--tone-ink-muted);
}
.masthead a {
  color: var(--tone-ink-secondary);
  font-weight: 500;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  gap: .5rem;
  transition: color var(--tone-dur-micro) var(--tone-ease-out);
}
.masthead a:hover { color: var(--tone-ink); }
.seal {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--tone-radius-pill);
  background: var(--tone-accent);
}
.postmark { font-family: var(--tone-font-sans); font-variant-numeric: tabular-nums; }
article { overflow-wrap: break-word; hanging-punctuation: first; }
article > :first-child { margin-top: 0; }
article h1, article h2, article h3, article h4, article h5, article h6 {
  color: var(--tone-ink);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: var(--tone-tracking-heading);
  margin: 1.85em 0 .65em;
  text-wrap: balance;
}
article h1 { font-size: 25px; letter-spacing: var(--tone-tracking-display); margin-top: 0; }
.article-title {
  color: var(--tone-ink);
  font-size: 26px;
  font-weight: 600;
  line-height: 1.26;
  letter-spacing: var(--tone-tracking-display);
  margin: 0 0 1.15em;
  text-wrap: balance;
  overflow-wrap: break-word;
}
article h2 { font-size: 20px; }
article h3 { font-size: 17px; }
article h4, article h5, article h6 { font-size: 15px; }
article p { margin: 0 0 1.05em; text-wrap: pretty; }
article strong { font-weight: 600; color: var(--tone-ink); }
article a {
  color: var(--tone-ink);
  text-decoration: underline;
  text-decoration-color: var(--tone-border-strong);
  text-decoration-thickness: 1px;
  text-underline-offset: .22em;
  transition: text-decoration-color var(--tone-dur-micro) var(--tone-ease-out);
}
article a:hover { text-decoration-color: var(--tone-ink); }
article img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1.5em auto;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  box-shadow: var(--tone-shadow-border);
}
article blockquote {
  margin: 1.4em 0;
  padding-block: .1em;
  padding-inline: 1.15em 0;
  border-inline-start: 2px solid var(--tone-border-control);
  color: var(--tone-ink-secondary);
}
article pre {
  margin: 1.4em 0;
  padding: 1em 1.15em;
  background: var(--tone-bg-subtle);
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  overflow-x: auto;
  font-family: var(--tone-font-mono);
  font-size: 13px;
  line-height: 1.65;
  direction: ltr;
  unicode-bidi: isolate;
}
article code {
  font-family: var(--tone-font-mono);
  font-size: 13px;
  background: var(--tone-bg-subtle);
  color: var(--tone-ink);
  padding: .12em .38em;
  border-radius: var(--tone-radius-sm);
  direction: ltr;
  unicode-bidi: isolate;
}
article pre code { background: transparent; padding: 0; font-size: inherit; }
.table-wrap { overflow-x: auto; margin: 1.4em 0; -webkit-overflow-scrolling: touch; }
.table-wrap table { margin: 0; }
article table { border-collapse: collapse; width: 100%; margin: 1.4em 0; font-size: 14px; font-variant-numeric: tabular-nums; }
article th, article td { border-bottom: 1px solid var(--tone-border); padding: .55em .65em; text-align: start; }
article th { font-weight: 500; color: var(--tone-ink-secondary); border-bottom-color: var(--tone-border-control); }
article h1, article h2, article h3 { scroll-margin-top: 1rem; }
article hr { border: none; border-top: 1px solid var(--tone-border); margin: 2.2em 0; }
article ul, article ol { padding-inline-start: 1.5em; margin: 0 0 1.05em; }
article li { margin: .3em 0; }
article li::marker { color: var(--tone-ink-muted); }
article li:has(> input[type=checkbox]) { list-style: none; margin-inline-start: -1.5em; }
${PAPER_CHECKBOX_STYLES}
article blockquote > :last-child { margin-bottom: 0; }
.gallery { margin-top: 2.2em; }
.gallery-item { margin: 1.5em 0; }
.gallery-item img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  box-shadow: var(--tone-shadow-border);
}
.gallery-item figcaption { margin-top: .6rem; text-align: center; color: var(--tone-ink-muted); font-size: 13px; }
.gallery hr { border: none; border-top: 1px solid var(--tone-border); margin: 2.2em 0 0; }
.gallery p a[download] {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}
audio { width: 100%; margin: .6em 0; }
.muted { color: var(--tone-ink-muted); font-variant-numeric: tabular-nums; }
.sheet > footer {
  margin-top: clamp(2.25rem, 6vw, 3rem);
  padding-top: 1.2rem;
  border-top: 1px solid var(--tone-border);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: .4rem 1rem;
  color: var(--tone-ink-secondary);
}
.sheet > footer .author { font-size: 15px; font-weight: 500; }
.sheet > footer .author::before { content: "— "; color: var(--tone-ink-muted); }
.sheet > footer time { font-size: 13px; color: var(--tone-ink-muted); font-variant-numeric: tabular-nums; }
.colophon { max-width: 42rem; margin: 1.4rem auto 0; text-align: center; font-size: 12px; color: var(--tone-ink-muted); }
.colophon a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: inherit;
  text-decoration: none;
  border-bottom: 1px solid var(--tone-border);
  padding-bottom: 1px;
  transition: color var(--tone-dur-micro) var(--tone-ease-out), border-color var(--tone-dur-micro) var(--tone-ease-out);
}
.colophon a:hover { color: var(--tone-ink); border-bottom-color: var(--tone-border-control); }
/* Shiki dual themes (article pages): syntax tokens arrive via CSS variables while
   code blocks sit on the quiet recessed Tone subtle surface. */
article pre.shiki { background-color: var(--tone-bg-subtle) !important; }
article pre.shiki span { color: var(--shiki-light); }
@media (prefers-color-scheme: dark) {
  :root:not(.light):not([data-theme="light"]):not([data-tone-mode="light"]) article pre.shiki span { color: var(--shiki-dark); }
}
:root.dark article pre.shiki span, :root[data-theme="dark"] article pre.shiki span, :root[data-tone-mode="dark"] article pre.shiki span { color: var(--shiki-dark); }
@media print {
  html, body { background: none; }
  .sheet { box-shadow: none; padding: 0; background: none; border-radius: 0; }
  .colophon { display: none; }
}
`;

export const PAPER_UNAVAILABLE_STYLES = `${PAPER_TOKENS}
body { display: grid; place-items: center; padding: 1.5rem; }
.note {
  max-width: 24rem;
  width: 100%;
  padding: 2rem 1.75rem;
  background: var(--tone-bg-surface);
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  box-shadow: var(--tone-shadow-border), var(--tone-specular-top), var(--tone-shadow-card);
  text-align: center;
}
.note .seal {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: var(--tone-radius-pill);
  background: var(--tone-accent);
  margin-bottom: 1rem;
}
.note p { margin: 0; font-size: 15px; color: var(--tone-ink-secondary); }
.note p + p { margin-top: .75rem; font-size: 13px; color: var(--tone-ink-muted); }
.note a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 1rem;
  color: var(--tone-ink-secondary);
  font-weight: 500;
  text-decoration: none;
  border-bottom: 1px solid var(--tone-border-strong);
  transition: color var(--tone-dur-micro) var(--tone-ease-out), border-color var(--tone-dur-micro) var(--tone-ease-out);
}
.note a:hover { color: var(--tone-ink); border-bottom-color: var(--tone-ink); }
`;

/**
 * "2026年10月29日" for the signature line. UTC like the rest of the page:
 * the Worker has no viewer timezone, and the machine-readable <time datetime>
 * carries the exact instant.
 */
export function paperDateZh(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

/**
 * Localized date string for article footers (UTC, matching paperDateZh).
 */
export function paperDateForLang(iso: string, lang: string | null): string {
  const raw = lang?.trim().toLowerCase() ?? "";
  if (!raw || raw.startsWith("zh")) return paperDateZh(iso);
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  try {
    return new Intl.DateTimeFormat(raw.replace(/_/g, "-"), {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
}

function padTwoDigits(n: number): string {
  return String(n).padStart(2, "0");
}

/** "2026 · 10 · 29" for the masthead postmark. */
export function paperPostmark(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return `${date.getUTCFullYear()} · ${padTwoDigits(date.getUTCMonth() + 1)} · ${padTwoDigits(date.getUTCDate())}`;
}

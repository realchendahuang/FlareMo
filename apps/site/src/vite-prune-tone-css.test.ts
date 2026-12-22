import { describe, expect, it } from "vitest";
import { pruneToneCss } from "../vite-prune-tone-css";

describe("pruneToneCss", () => {
  it("keeps @layer tone.tokens, keyframes, non-tone rules, and used .tone-* rules", () => {
    const input = `
@layer tone.tokens {
  :root { --tone-bg: #f7f7f5; }
  .dark { --tone-bg: #111110; }
}
@keyframes tone-spin { to { transform: rotate(360deg); } }
body { margin: 0; }
.tone-glass-bar { background: var(--tone-bg-popover); }
.tone-unused-widget { color: red; }
.tone-card:not(.tone-unused-flag) { border: 1px solid; }
.tone-glass-floating, .tone-unused-modal { backdrop-filter: blur(12px); }
@media (prefers-reduced-motion: reduce) {
  .tone-unused-widget { animation: none; }
  .tone-glass-bar { transition: none; }
}
@layer utilities {
  .\\[&_svg\\:not\\(\\[class\\*\\=\\'size-\\'\\]\\)\\]\\:size-4 svg { width: 1rem; }
}
@layer tone.utilities {
  @starting-style { .tone-unused-toast { opacity: 0; } }
  .tone-unused-marquee { animation: spin 1s linear; }
  .tone-glass-bar { backdrop-filter: blur(8px); }
}
`;
    const out = pruneToneCss(
      input,
      new Set(["tone-glass-bar", "tone-card", "tone-glass-floating"]),
    );
    expect(out).toContain("--tone-bg: #f7f7f5;");
    expect(out).toContain("--tone-bg: #111110;");
    expect(out).toContain("@keyframes tone-spin");
    expect(out).toContain("body{ margin: 0; }");
    expect(out).toContain(".tone-glass-bar");
    expect(out).toContain(".tone-card:not(.tone-unused-flag)");
    expect(out).toContain(
      ".tone-glass-floating{ backdrop-filter: blur(12px); }",
    );
    expect(out).not.toContain(".tone-unused-widget");
    expect(out).not.toContain(".tone-unused-modal");
    expect(out).not.toContain(".tone-unused-toast");
    expect(out).not.toContain(".tone-unused-marquee");
  });
});

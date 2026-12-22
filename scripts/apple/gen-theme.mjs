#!/usr/bin/env node
/**
 * 设计 token 生成器：
 *   apps/web/src/styles/tone.css + apps/web/src/index.css
 *     → packages/apple/FlareMoKit/Sources/FlareMoDesign/Generated/Theme.swift
 *     → packages/kotlin/shared/ui/src/commonMain/kotlin/dev/flaremo/ui/theme/Theme.kt
 *
 * 为什么生成而不是手抄：颜色与圆角只有一处事实源（Web 的 Tone UI TN-BRAND-111 +
 * FlareMo Radix Sand × Pure Ink 覆盖层），手抄必然漂。
 * 本脚本做三件事：合并 tone.css 与 index.css 的 :root / .dark → 展开 var() →
 * oklch / hex / rgb(a) 统一转成 sRGB 0–255 整数分量，同时保证 Swift 侧值类型标注
 * `nonisolated` 以兼容 Swift 6 `defaultIsolation(MainActor)` 与 iOS 26/27 动态渲染线程。
 *
 * 用法：
 *   node scripts/apple/gen-theme.mjs            # 生成 Theme.swift 与 Theme.kt
 *   node scripts/apple/gen-theme.mjs --check    # 只校验生成物是否最新（CI/门禁用）
 *
 * 相关文档：docs/native-clients.md §7.2、docs/design-system.md。
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../..");
const TONE_CSS_PATH = resolve(REPO, "apps/web/src/styles/tone.css");
const INDEX_CSS_PATH = resolve(REPO, "apps/web/src/index.css");
const OUT_PATH = resolve(
  REPO,
  "packages/apple/FlareMoKit/Sources/FlareMoDesign/Generated/Theme.swift",
);
const KT_OUT_PATH = resolve(
  REPO,
  "packages/kotlin/shared/ui/src/commonMain/kotlin/dev/flaremo/ui/theme/Theme.kt",
);

/* ------------------------------------------------------------------ *
 * 1. 解析 CSS（支持 @layer 容器与逗号分隔选择器）
 * ------------------------------------------------------------------ */

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * 极简 CSS 规则解析器。只服务本仓库的 tone.css 与 index.css：
 * 返回 [{ selector, atRules: string[], body: string }]
 */
function parseRules(css) {
  const rules = [];
  const stack = [];
  let prelude = "";
  let decls = "";
  let i = 0;

  const collecting = () => stack.length > 0 && stack[stack.length - 1].collect;

  while (i < css.length) {
    const ch = css[i];
    if (ch === "{") {
      const head = prelude.trim();
      prelude = "";
      const isAt = head.startsWith("@");
      // 选择器块与 @theme 块装声明；@layer / @media / @supports 只是容器。
      stack.push({
        selector: head,
        isAt,
        collect: !isAt || head.startsWith("@theme"),
      });
      if (collecting()) decls = "";
      i++;
      continue;
    }
    if (ch === "}") {
      const frame = stack.pop();
      if (frame?.collect) {
        rules.push({
          selector: frame.selector,
          atRules: stack.filter((f) => f.isAt).map((f) => f.selector),
          body: decls,
        });
      }
      prelude = "";
      decls = "";
      i++;
      continue;
    }
    if (ch === ";") {
      if (collecting()) decls += `${prelude.trim()};`;
      prelude = "";
      i++;
      continue;
    }
    if (collecting()) decls += ch;
    else prelude += ch;
    i++;
  }
  return rules;
}

/** 按括号深度切分，避免 var(...)/oklch(...)/rgba(...) 里的逗号与分号被误切。 */
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === separator && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function declarationsOf(body) {
  const map = new Map();
  for (const decl of splitTopLevel(body, ";")) {
    const idx = decl.indexOf(":");
    if (idx === -1) continue;
    const name = decl.slice(0, idx).trim();
    const value = decl.slice(idx + 1).trim();
    if (name.startsWith("--")) map.set(name, value);
  }
  return map;
}

/**
 * 收集匹配某精确选择器（支持逗号列表中的一项，且不在 @media/@supports 媒体块内）的全部声明。
 * 允许顶层块或 `@layer tone.tokens` 块，后者在 tone.css 中承载全站基础 token。
 */
function collectDecls(rules, targetSelector, { allowedLayers = [] } = {}) {
  const merged = new Map();
  for (const rule of rules) {
    const validAtRules = rule.atRules.every((at) =>
      allowedLayers.some((layer) => at === layer),
    );
    if (!validAtRules) continue;
    const selectors = splitTopLevel(rule.selector, ",").map((s) =>
      s.replace(/\s+/g, " ").trim(),
    );
    if (!selectors.includes(targetSelector)) continue;
    for (const [k, v] of declarationsOf(rule.body)) {
      merged.set(k, v);
    }
  }
  return merged;
}

/* ------------------------------------------------------------------ *
 * 2. 色彩空间转换：oklch / #hex / rgb(a) → sRGB
 *    oklch 公式来源：CSS Color 4 / Björn Ottosson oklab 参考实现
 * ------------------------------------------------------------------ */

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function parseOklchNumber(raw, scale = 1) {
  if (raw === undefined) return undefined;
  return raw.endsWith("%") ? (parseFloat(raw) / 100) * scale : parseFloat(raw);
}

function srgbGamma(v) {
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
}

function parseOklch(value) {
  const match = value.match(
    /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+%?))?\s*\)$/,
  );
  if (!match) return null;
  const [, lRaw, cRaw, hRaw, aRaw] = match;
  const parsedAlpha = aRaw === undefined ? 1 : parseOklchNumber(aRaw);
  return {
    lightness: parseOklchNumber(lRaw),
    chroma: parseOklchNumber(cRaw, 0.4),
    hue: parseFloat(hRaw),
    alpha: parsedAlpha > 1 ? parsedAlpha / 100 : parsedAlpha,
  };
}

function oklchToSRGB({ lightness: L, chroma: C, hue: H, alpha }) {
  const hueRad = (H * Math.PI) / 180;
  const a = C * Math.cos(hueRad);
  const b = C * Math.sin(hueRad);

  const lPrime = L + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = L - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = L - 0.0894841775 * a - 1.291485548 * b;

  const l = lPrime ** 3;
  const m = mPrime ** 3;
  const s = sPrime ** 3;

  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];

  const [r, g, bl] = linear.map((v) =>
    Math.round(clamp01(srgbGamma(clamp01(v))) * 255),
  );

  return { r, g, b: bl, a: Number(clamp01(alpha).toFixed(4)) };
}

function parseHex(value) {
  const match = value.match(
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/,
  );
  if (!match) return null;
  const hex = match[1];
  if (hex.length === 3) {
    return {
      r: parseInt(hex[0] + hex[0], 16),
      g: parseInt(hex[1] + hex[1], 16),
      b: parseInt(hex[2] + hex[2], 16),
      a: 1,
    };
  }
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a =
    hex.length === 8
      ? Number((parseInt(hex.slice(6, 8), 16) / 255).toFixed(4))
      : 1;
  return { r, g, b, a };
}

function parseRgb(value) {
  const match = value.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+%?))?\s*\)$/,
  );
  if (!match) return null;
  const [, rRaw, gRaw, bRaw, aRaw] = match;
  let alpha = 1;
  if (aRaw !== undefined) {
    alpha = aRaw.endsWith("%") ? parseFloat(aRaw) / 100 : parseFloat(aRaw);
  }
  return {
    r: Math.round(Math.min(255, Math.max(0, parseFloat(rRaw)))),
    g: Math.round(Math.min(255, Math.max(0, parseFloat(gRaw)))),
    b: Math.round(Math.min(255, Math.max(0, parseFloat(bRaw)))),
    a: Number(clamp01(alpha).toFixed(4)),
  };
}

/* ------------------------------------------------------------------ *
 * 3. 取值：合并 tone.css 与 index.css 的 :root / .dark，展开 var(--x)
 * ------------------------------------------------------------------ */

function resolveValue(prop, layerOwn, fallback, seen = new Set()) {
  if (seen.has(prop)) throw new Error(`${prop} 存在循环 var() 引用`);
  seen.add(prop);
  const raw = layerOwn.get(prop) ?? fallback.get(prop);
  if (raw === undefined) return undefined;
  const varMatch = raw.match(/^var\(\s*(--[\w-]+)(?:\s*,\s*([^)]+))?\s*\)$/);
  if (varMatch) {
    const resolved = resolveValue(varMatch[1], layerOwn, fallback, seen);
    if (resolved !== undefined) return resolved;
    return varMatch[2]?.trim();
  }
  return raw;
}

function parseColorValue(raw, prop) {
  if (raw === undefined) throw new Error(`缺少 token ${prop}`);
  const trimmed = raw.trim();
  if (trimmed === "transparent" || trimmed === "none") {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const hex = parseHex(trimmed);
  if (hex) return hex;
  const rgb = parseRgb(trimmed);
  if (rgb) return rgb;
  const oklch = parseOklch(trimmed);
  if (oklch) return oklchToSRGB(oklch);
  throw new Error(
    `${prop} 的值「${trimmed}」不是 hex / rgb(a) / oklch() / transparent，生成器不认这种写法`,
  );
}

/** 从类似 `inset 0 1px 0 rgba(255, 255, 255, 0.055)` 或 `none` 的声明里抽出颜色值。 */
function parseEmbeddedColor(raw, prop) {
  if (raw === undefined) throw new Error(`缺少 token ${prop}`);
  const trimmed = raw.trim();
  if (trimmed === "none" || trimmed === "transparent") {
    return { r: 255, g: 255, b: 255, a: 0 };
  }
  const colorMatch = trimmed.match(
    /(oklch\([^)]*\)|rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}|transparent)\s*$/,
  );
  if (!colorMatch) {
    throw new Error(`${prop} 中未找到合法颜色：${trimmed}`);
  }
  return parseColorValue(colorMatch[1], prop);
}

const px = (raw) => {
  if (raw === undefined) return undefined;
  const value = raw.trim();
  if (value === "0") return 0;
  if (value.endsWith("px")) return parseFloat(value);
  if (value.endsWith("rem")) return parseFloat(value) * 16;
  throw new Error(`看不懂的长度值：${value}`);
};

const percentOrFactor = (raw) => {
  if (raw === undefined) return undefined;
  const value = raw.trim();
  if (value.endsWith("%")) return Number((parseFloat(value) / 100).toFixed(4));
  return parseFloat(value);
};

const ms = (raw) => {
  if (raw === undefined) return undefined;
  const value = raw.trim();
  if (value.endsWith("ms")) return parseFloat(value);
  if (value.endsWith("s")) return parseFloat(value) * 1000;
  throw new Error(`看不懂的时长值：${value}`);
};

function parseCubicBezier(raw, prop) {
  const match = raw?.match(
    /^cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/,
  );
  if (!match) throw new Error(`${prop} 不是 cubic-bezier：${raw}`);
  return match.slice(1, 5).map(Number);
}

/** 解析 `0 1px 2px oklch(...)` 这类阴影，返回层数组（CSS 的 spread SwiftUI 没有对应项，保留数值）。 */
function parseShadow(raw, prop) {
  if (raw === undefined) return [];
  if (raw === "transparent" || raw === "none") return [];
  return splitTopLevel(raw, ",").map((layer) => {
    const colorMatch = layer.match(
      /(oklch\([^)]*\)|transparent|#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))\s*$/,
    );
    if (!colorMatch) throw new Error(`${prop} 的阴影层缺颜色：${layer}`);
    const color = parseColorValue(colorMatch[1], prop);
    const lengths = layer
      .slice(0, colorMatch.index)
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(px);
    if (lengths.length < 3)
      throw new Error(`${prop} 的阴影层长度不足：${layer}`);
    const [x = 0, y = 0, blur = 0, spread = 0] = lengths;
    return { x, y, blur, spread, color };
  });
}

/* ------------------------------------------------------------------ *
 * 4. 主流程：合并 tone.css（基础 Tone UI）+ index.css（FlareMo 覆盖层）
 * ------------------------------------------------------------------ */

const toneCss = stripComments(readFileSync(TONE_CSS_PATH, "utf8"));
const indexCss = stripComments(readFileSync(INDEX_CSS_PATH, "utf8"));
const toneRules = parseRules(toneCss);
const indexRules = parseRules(indexCss);

const toneLight = collectDecls(toneRules, ":root", {
  allowedLayers: ["@layer tone.tokens"],
});
const toneDark = collectDecls(toneRules, ".dark", {
  allowedLayers: ["@layer tone.tokens"],
});
const indexLight = collectDecls(indexRules, ":root");
const indexDark = collectDecls(indexRules, ".dark");

const light = new Map([...toneLight, ...indexLight]);
const darkOwn = new Map([...toneDark, ...indexDark]);

if (light.size === 0 || darkOwn.size === 0) {
  throw new Error("未能解析 tone.css / index.css 的 :root 或 .dark 规则");
}

// @theme inline 里放的是 Tailwind 的别名与动效曲线（--ease-*），
// 它们不在 :root 里，取标量时要一起看。
const themeRule = indexRules.find(
  (r) => r.selector === "@theme inline" && r.atRules.length === 0,
);
const themeDecls = themeRule ? declarationsOf(themeRule.body) : new Map();
/** 取标量 token：先看合并后的 :root，再看 @theme inline。 */
const scalar = (prop) => light.get(prop) ?? themeDecls.get(prop);

const colorToken = (prop, { embedded = false } = {}) => {
  const lightRaw = resolveValue(prop, light, new Map());
  const darkRaw = resolveValue(prop, darkOwn, light);
  const parser = embedded ? parseEmbeddedColor : parseColorValue;
  return {
    light: parser(lightRaw, prop),
    dark: parser(darkRaw, prop),
  };
};

/**
 * 统一颜色规格清单：
 * - `name`: 生成的 Swift/Kotlin 标识符
 * - `prop`: 来源 CSS 变量
 * - `embedded`: 是否从 box-shadow 声明中提取颜色（如 `--tone-specular-top`）
 * - 完整覆盖 Tone UI (TN-BRAND-111 v1.3) 90/9/1 语义色，同时保留所有历史属性名零破坏兼容。
 */
const COLOR_GROUPS = [
  {
    title: "Tone UI · 90% Radix Sand 中性表面",
    note: "画布/卡片/内凹/抬升/浮层玻璃条，严格遵循单调暗色明度阶梯（无噪点纸纹）。",
    entries: [
      { name: "canvas", prop: "--tone-bg" },
      { name: "surface", prop: "--tone-bg-surface" },
      { name: "surfaceSubtle", prop: "--tone-bg-subtle" },
      { name: "surfaceElevated", prop: "--tone-bg-elevated" },
      { name: "overlayBar", prop: "--tone-glass-bar-bg" },
    ],
  },
  {
    title: "Tone UI · 9% Pure Ink 墨阶与主行动",
    note: "四阶暖墨 + 单色 Pure Ink 主行动 CTA；严禁对 muted/faint 再叠 opacity 变淡。",
    entries: [
      { name: "ink", prop: "--tone-ink" },
      { name: "inkSecondary", prop: "--tone-ink-secondary" },
      { name: "inkMuted", prop: "--tone-ink-muted" },
      { name: "inkFaint", prop: "--tone-ink-faint" },
      { name: "purePrimary", prop: "--tone-primary" },
      { name: "onPurePrimary", prop: "--tone-ink-on-primary" },
      { name: "borderControl", prop: "--tone-border-control" },
      { name: "specularTop", prop: "--tone-specular-top", embedded: true },
    ],
  },
  {
    title: "Tone UI · <= 1% 品牌点缀与危险状态",
    note: "火焰橙仅用于品牌印记、置顶与关键高亮；彩色实底文字恒为 #FFFFFF（--brand-gradient-foreground）。",
    entries: [
      { name: "brandAccent", prop: "--tone-accent" },
      { name: "onBrandAccent", prop: "--brand-gradient-foreground" },
      { name: "danger", prop: "--tone-danger" },
      { name: "onDanger", prop: "--tone-ink-on-danger" },
      { name: "dangerInk", prop: "--tone-danger-ink" },
      { name: "dangerSoft", prop: "--tone-danger-soft" },
      { name: "dangerBorder", prop: "--tone-danger-border" },
    ],
  },
  {
    title: "品牌色阶",
    note: "火焰橙 → 珊瑚，来自 logo 渐变采样。品牌色仅作 <= 1% 点缀，不铺大面积。",
    entries: [
      { name: "brand50", prop: "--brand-50" },
      { name: "brand100", prop: "--brand-100" },
      { name: "brand200", prop: "--brand-200" },
      { name: "brand300", prop: "--brand-300" },
      { name: "brand400", prop: "--brand-400" },
      { name: "brand500", prop: "--brand-500" },
      { name: "brand600", prop: "--brand-600" },
      { name: "brand700", prop: "--brand-700" },
      { name: "brandCoral", prop: "--brand-coral" },
    ],
  },
  {
    title: "表面与文字（兼容槽位）",
    note: "与 Tone UI Radix Sand 暖中性完全同值，保障桌面与既有视图无缝升级。",
    entries: [
      { name: "background", prop: "--background" },
      { name: "foreground", prop: "--foreground" },
      { name: "card", prop: "--card" },
      { name: "cardForeground", prop: "--card-foreground" },
      { name: "popover", prop: "--popover" },
      { name: "popoverForeground", prop: "--popover-foreground" },
      { name: "secondary", prop: "--secondary" },
      { name: "secondaryForeground", prop: "--secondary-foreground" },
      { name: "accent", prop: "--accent" },
      { name: "accentForeground", prop: "--accent-foreground" },
      { name: "muted", prop: "--muted" },
      { name: "mutedForeground", prop: "--muted-foreground" },
    ],
  },
  {
    title: "交互与状态（兼容槽位 · primary 已对齐 Tone UI Pure Ink）",
    note: "primary / primaryForeground 统一对齐 --tone-primary / --tone-ink-on-primary（单色主 CTA）；品牌橙请显式用 brandAccent / onBrandAccent。",
    entries: [
      { name: "primary", prop: "--tone-primary" },
      { name: "primaryForeground", prop: "--tone-ink-on-primary" },
      { name: "destructive", prop: "--destructive" },
      { name: "success", prop: "--success" },
      { name: "successForeground", prop: "--success-foreground" },
      { name: "warning", prop: "--warning" },
      { name: "warningForeground", prop: "--warning-foreground" },
      { name: "info", prop: "--info" },
      { name: "infoForeground", prop: "--info-foreground" },
      { name: "successEmphasis", prop: "--success-emphasis" },
      { name: "warningEmphasis", prop: "--warning-emphasis" },
      { name: "infoEmphasis", prop: "--info-emphasis" },
    ],
  },
  {
    title: "描边",
    note: "分隔一律 1px 发丝线（border）；交互控件描边用 borderControl（>= 3:1）。",
    entries: [
      { name: "border", prop: "--border" },
      { name: "input", prop: "--tone-border-control" },
      { name: "ring", prop: "--ring" },
    ],
  },
  {
    title: "玻璃材质（仅限临时浮层）",
    note: "来自 Tone UI --tone-glass-*：严禁用于普通卡片/侧栏，仅用于浮层与吸顶栏。",
    entries: [
      { name: "glassTint", prop: "--tone-glass-bg" },
      { name: "glassRim", prop: "--tone-glass-specular" },
      { name: "glassEdge", prop: "--tone-glass-border" },
      { name: "glassShadow", prop: "--tone-border-subtle" },
    ],
  },
];

const RESOLVED_GROUPS = COLOR_GROUPS.map((group) => ({
  ...group,
  entries: group.entries.map((entry) => ({
    ...entry,
    token: colorToken(entry.prop, { embedded: entry.embedded }),
  })),
}));

const ALL_COLOR_ENTRIES = RESOLVED_GROUPS.flatMap((g) => g.entries);

const fmtRGBA = (c) =>
  `FMRGBA(red: ${c.r}, green: ${c.g}, blue: ${c.b}, alpha: ${c.a})`;

const colorGroupsSwift = RESOLVED_GROUPS.map((group) => {
  const entries = group.entries.map(
    ({ name, prop, token }) =>
      `    /// \`${prop}\`\n    public static let ${name} = FMColorToken(\n        light: ${fmtRGBA(token.light)},\n        dark: ${fmtRGBA(token.dark)}\n    )`,
  );
  return `    // MARK: ${group.title}\n\n    /// ${group.note}\n${entries.join("\n\n")}`;
}).join("\n\n");

const colorSection = `/// Tone UI (TN-BRAND-111 v1.3 · Radix Sand × Pure Ink) 全部颜色 token。每一项都是亮/暗成对的，跟随系统外观解析。\nnonisolated public enum FMColor {\n${colorGroupsSwift}\n}`;

const shapeStyleSection = `extension ShapeStyle where Self == Color {\n${ALL_COLOR_ENTRIES.map(
  ({ name }) =>
    `    /// FMColor.${name}\n    public static var fm${name.charAt(0).toUpperCase() + name.slice(1)}: Color { FMColor.${name}.color }`,
).join("\n\n")}\n}`;

// 圆角：采用 Tone UI Apple G² 连续曲率阶梯（sm=6 / md=10 / lg=16 / xl=22 / pill=9999）
const toneRadiusSm = px(scalar("--tone-radius-sm"));
const toneRadiusMd = px(scalar("--tone-radius-md"));
const toneRadiusLg = px(scalar("--tone-radius-lg"));
const toneRadiusXl = px(scalar("--tone-radius-xl"));
const toneRadiusPill = px(scalar("--tone-radius-pill"));

const swiftRadii = [
  ["xs", 4, "紧凑角标兜底"],
  ["sm", toneRadiusSm, "`--tone-radius-sm`（标签/小徽章）"],
  ["md", toneRadiusMd, "`--tone-radius-md`（控件/输入框/按钮）"],
  ["lg", toneRadiusLg, "`--tone-radius-lg`（卡片/面板）"],
  ["xl", toneRadiusXl, "`--tone-radius-xl`（弹窗/抽屉）"],
  ["xxl", toneRadiusXl, "兼容别名（= xl）"],
  ["xxxl", toneRadiusXl + 4, "兼容别名"],
  ["xxxxl", toneRadiusXl + 8, "兼容别名"],
  ["pill", toneRadiusPill, "`--tone-radius-pill`（全胶囊）"],
];

const radiusSection = swiftRadii
  .map(
    ([name, val, note]) =>
      `    /// ${note} = ${val}pt\n    public static let ${name}: CGFloat = ${val}`,
  )
  .join("\n\n");

function renderSwiftShadowLayers(layers) {
  if (layers.length === 0) return "[]";
  return `[\n${layers.map((l) => `            FMShadowLayer(x: ${l.x}, y: ${l.y}, blur: ${l.blur}, spread: ${l.spread}, rgba: FMRGBA(red: ${l.color.r}, green: ${l.color.g}, blue: ${l.color.b}, alpha: ${l.color.a}))`).join(",\n")}\n        ]`;
}

// 阴影
const shadowPropNames = [
  "--shadow-xs",
  "--shadow-sm",
  "--shadow-md",
  "--shadow-lg",
];
const shadowSection = shadowPropNames
  .map((prop) => {
    const name = prop.replace("--shadow-", "");
    const lightLayers = parseShadow(resolveValue(prop, light, new Map()), prop);
    const darkLayers = parseShadow(resolveValue(prop, darkOwn, light), prop);
    return `    /// \`${prop}\`，暗色下全部归零（层级改由表面明度 + 1px 顶部高光表达）\n    public static let ${name} = FMShadowToken(\n        light: ${renderSwiftShadowLayers(lightLayers)},\n        dark: ${renderSwiftShadowLayers(darkLayers)}\n    )`;
  })
  .join("\n\n");

// 动效
const motionSection = [
  ["feedback", "--duration-fast", "交互反馈（hover、按压、开关）"],
  ["overlay", "--duration-overlay", "浮层（菜单、popover、tooltip）"],
  ["surface", "--duration-surface", "表面（弹窗、抽屉、页面入场）"],
]
  .map(([name, prop, note]) => {
    const value = ms(scalar(prop));
    return `    /// ${note}：\`${prop}\`\n    public static let ${name} = FMDuration(milliseconds: ${value})`;
  })
  .concat(
    [
      ["expo", "--ease-out-expo", "长尾减速，入场"],
      ["signal", "--ease-signal", "KOSX 签名曲线，默认用它"],
      ["spring", "--ease-spring", "微小弹跳，只给 <140ms 的小元素"],
      ["exit", "--tone-ease-exit", "退出加速曲线（退出快于进入）"],
    ].map(([name, prop, note]) => {
      const [x1, y1, x2, y2] = parseCubicBezier(scalar(prop), prop);
      return `    /// ${note}：\`${prop}\`\n    public static let ${name} = FMCurve(x1: ${x1}, y1: ${y1}, x2: ${x2}, y2: ${y2})`;
    }),
  )
  .join("\n\n");

const glassBlur = px(scalar("--tone-glass-blur"));
const glassBarBlur = px(scalar("--tone-glass-bar-blur"));
const glassSaturate = percentOrFactor(scalar("--tone-glass-saturate"));

/* ------------------------------------------------------------------ *
 * 5. 输出 Swift
 * ------------------------------------------------------------------ */

const swift = `// 本文件由 scripts/apple/gen-theme.mjs 从 apps/web/src/styles/tone.css 与 apps/web/src/index.css 生成，请勿手改。
// 重新生成：node scripts/apple/gen-theme.mjs（或 pnpm apple:theme）
//
// 为什么原生端不手写色值：Web 的 Tone UI token 是唯一事实源，手抄必然漂。
// 生成器做三件事：合并 tone.css + index.css → 展开 var() → 统一转成 sRGB 整数分量。

import Foundation
import SwiftUI

// MARK: - 基础类型

/// 一个 sRGB 颜色，分量是 0–255 整数、alpha 是 0–1。
/// 标记 \`nonisolated\`：避免 SwiftUI 后台渲染线程（iOS \`ViewGraphDisplayLink.asyncThread\`）访问触发 MainActor 隔离崩溃。
nonisolated public struct FMRGBA: Sendable, Hashable {
    public let red: UInt8
    public let green: UInt8
    public let blue: UInt8
    public let alpha: Double

    public init(red: UInt8, green: UInt8, blue: UInt8, alpha: Double = 1) {
        self.red = red
        self.green = green
        self.blue = blue
        self.alpha = alpha
    }

    /// 不透明时输出 \`#rrggbb\`，有 alpha 时输出 \`#rrggbbaa\`（设计对照、快照测试断言用）。
    public var hex: String {
        let base = String(format: "#%02x%02x%02x", red, green, blue)
        guard alpha < 1 else { return base }
        return base + String(format: "%02x", Int((alpha * 255).rounded()))
    }

    #if os(macOS)
    public var platform: NSColor {
        NSColor(srgbRed: CGFloat(red) / 255, green: CGFloat(green) / 255, blue: CGFloat(blue) / 255, alpha: CGFloat(alpha))
    }
    #else
    public var platform: UIColor {
        UIColor(red: CGFloat(red) / 255, green: CGFloat(green) / 255, blue: CGFloat(blue) / 255, alpha: CGFloat(alpha))
    }
    #endif
}

/// 亮/暗成对的颜色 token。解析是懒的：跟随系统外观自动切换，且标记 \`nonisolated\`，
/// 避免 SwiftUI 后台渲染线程（iOS \`ViewGraphDisplayLink.asyncThread\`）解析动态颜色时触发 MainActor 隔离崩溃。
nonisolated public struct FMColorToken: Sendable, Hashable {
    public let light: FMRGBA
    public let dark: FMRGBA

    public init(light: FMRGBA, dark: FMRGBA) {
        self.light = light
        self.dark = dark
    }

    /// 跟随系统外观的 SwiftUI 颜色。
    public var color: Color {
        let lightColor = light.platform
        let darkColor = dark.platform
        #if os(macOS)
        return Color(nsColor: NSColor(name: nil) { appearance in
            let isDark = appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            return isDark ? darkColor : lightColor
        })
        #else
        return Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? darkColor : lightColor
        })
        #endif
    }

    /// 指定外观取色（快照测试固定 light/dark 用，正常界面用 \`color\`）。
    public func color(for colorScheme: ColorScheme) -> Color {
        (colorScheme == .dark ? dark : light).platform.swiftUIColor
    }
}

/// 一层阴影。CSS 的 \`spread\` 在 SwiftUI 没有对应参数，数值保留下来，
/// 由 \`View.fmShadow(_:)\` 用「放大 blur 抵消 spread」的方式近似。
nonisolated public struct FMShadowLayer: Sendable, Hashable {
    public let x: CGFloat
    public let y: CGFloat
    public let blur: CGFloat
    public let spread: CGFloat
    public let rgba: FMRGBA

    public init(x: CGFloat, y: CGFloat, blur: CGFloat, spread: CGFloat, rgba: FMRGBA) {
        self.x = x
        self.y = y
        self.blur = blur
        self.spread = spread
        self.rgba = rgba
    }

    public var color: Color { rgba.platform.swiftUIColor }
}

/// 亮/暗成对的阴影 token。暗色下全部归零属于设计决定，不是缺失。
nonisolated public struct FMShadowToken: Sendable, Hashable {
    public let light: [FMShadowLayer]
    public let dark: [FMShadowLayer]

    public init(light: [FMShadowLayer], dark: [FMShadowLayer]) {
        self.light = light
        self.dark = dark
    }

    public func layers(for colorScheme: ColorScheme) -> [FMShadowLayer] {
        colorScheme == .dark ? dark : light
    }
}

/// 动效时长。三档是硬约束（见 docs/design-system.md「动效」），不要新增档位。
nonisolated public struct FMDuration: Sendable, Hashable {
    public let milliseconds: Double

    public init(milliseconds: Double) {
        self.milliseconds = milliseconds
    }

    public var seconds: Double { milliseconds / 1000 }

    /// 平台开关 reduced-motion 时返回 0，调用方拿去喂 Animation 即可静默降级。
    @MainActor
    public var animation: Animation {
        Animation.timingCurve(0.22, 1, 0.36, 1, duration: FMAnimationPolicy.scale(seconds))
    }
}

/// 三次贝塞尔曲线，与 CSS 的 cubic-bezier(x1,y1,x2,y2) 一一对应。
nonisolated public struct FMCurve: Sendable, Hashable {
    public let x1: Double
    public let y1: Double
    public let x2: Double
    public let y2: Double

    public init(x1: Double, y1: Double, x2: Double, y2: Double) {
        self.x1 = x1
        self.y1 = y1
        self.x2 = x2
        self.y2 = y2
    }

    @MainActor
    public func animation(duration: FMDuration) -> Animation {
        Animation.timingCurve(x1, y1, x2, y2, duration: FMAnimationPolicy.scale(duration.seconds))
    }
}

// MARK: - Tokens

${colorSection}

${shapeStyleSection}

/// Tone UI Apple G² 连续曲率圆角阶梯（sm=6 / md=10 / lg=16 / xl=22 / pill=9999）。
nonisolated public enum FMRadius {
${radiusSection}
}

/// 两层阴影：贴边的 contact + 弥散的 ambient。亮色暖调，暗色归零。
nonisolated public enum FMShadow {
${shadowSection}
}

/// 动效：时长三档 + 曲线四条（含退出加速曲线 \`exit\`）。
nonisolated public enum FMMotion {
${motionSection}
}

/// 玻璃材质参数（仅限临时浮层 / 吸顶条；普通卡片一律不透明）。
nonisolated public enum FMGlass {
    /// \`--tone-glass-blur\`：浮层 backdrop 模糊半径
    public static let blur: CGFloat = ${glassBlur}
    /// \`--tone-glass-bar-blur\`：吸顶/吸底条模糊半径
    public static let barBlur: CGFloat = ${glassBarBlur}
    /// \`--tone-glass-saturate\`：backdrop 饱和度系数
    public static let saturate: Double = ${glassSaturate}
}

#if os(macOS)
extension NSColor {
    /// FMRGBA.platform → SwiftUI Color。
    nonisolated fileprivate var swiftUIColor: Color { Color(nsColor: self) }
}
#else
extension UIColor {
    /// FMRGBA.platform → SwiftUI Color。
    nonisolated fileprivate var swiftUIColor: Color { Color(self) }
}
#endif
`;

/* ------------------------------------------------------------------ *
 * 6. 输出 Kotlin（Compose Multiplatform）
 *
 * Compose 没有 oklch，颜色在生成期统一转为 ARGB；与 Swift 侧逐位同源。
 * ------------------------------------------------------------------ */

const ktColor = (c) => {
  const hex = [c.r, c.g, c.b]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const alpha = Math.round(c.a * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
  return `Color(0x${alpha}${hex})`;
};

const ktColorsBlock = (themeKey) =>
  ALL_COLOR_ENTRIES.map(
    ({ name, token }) => `        ${name} = ${ktColor(token[themeKey])},`,
  ).join("\n");

const KT_COLOR_FIELDS = ALL_COLOR_ENTRIES.map(
  ({ name, prop }) => `    /** \`${prop}\` */\n    val ${name}: Color,`,
).join("\n");

const kotlin = `// 本文件由 scripts/apple/gen-theme.mjs 从 apps/web/src/styles/tone.css 与 apps/web/src/index.css 生成，请勿手改。
// 重新生成：node scripts/apple/gen-theme.mjs（或 pnpm apple:theme）
//
// Compose 没有 oklch，颜色在生成期就转成 ARGB；同一份转换也用于 Swift 侧，
// 两端色值逐位相同。禁止在 Kotlin 业务代码里手写十六进制色值。

package dev.flaremo.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Tone UI (TN-BRAND-111 v1.3 · Radix Sand × Pure Ink) 全部颜色 token，亮/暗各一份。 */
@Immutable
data class FlareMoColors(
${KT_COLOR_FIELDS}
)

val FlareMoLightColors = FlareMoColors(
${ktColorsBlock("light")}
)

val FlareMoDarkColors = FlareMoColors(
${ktColorsBlock("dark")}
)

/** Tone UI Apple G² 连续曲率圆角阶梯（6 / 10 / 16 / 22 / 999dp）。控件/卡片/弹窗对应 md/lg/xl。 */
@Immutable
data class FlareMoRadii(
    val sm: Dp = ${toneRadiusSm}.dp,
    val md: Dp = ${toneRadiusMd}.dp,
    val lg: Dp = ${toneRadiusLg}.dp,
    val xl: Dp = ${toneRadiusXl}.dp,
    val xxl: Dp = ${toneRadiusXl}.dp,
    val xxxl: Dp = ${toneRadiusXl + 4}.dp,
    val pill: Dp = 999.dp,
    val control: Dp = ${toneRadiusMd}.dp,
    val card: Dp = ${toneRadiusLg}.dp,
    val dialog: Dp = ${toneRadiusXl}.dp,
)

/** 动效时长三档（毫秒，均 <= 250ms）。 */
@Immutable
data class FlareMoMotion(
    val feedbackMs: Int = ${ms(scalar("--duration-fast"))},
    val overlayMs: Int = ${ms(scalar("--duration-overlay"))},
    val surfaceMs: Int = ${ms(scalar("--duration-surface"))},
)

/** 全站排版阶梯，字号/行高（sp）与 Web 端 Tone UI Type Scale 对齐（硬下限 12sp，字重 400/500/600）。 */
@Immutable
data class FlareMoTypography(
    /** 统计大数 text-2xl + tabular-nums */
    val display: TextStyle = TextStyle(fontSize = 24.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    /** 页面大标题 text-xl */
    val title: TextStyle = TextStyle(fontSize = 20.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold),
    /** 弹窗/区域标题 text-base */
    val headline: TextStyle = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    /** 卡片标题 */
    val cardTitle: TextStyle = TextStyle(fontSize = 15.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium),
    /** 笔记正文 15sp / leading-7 */
    val body: TextStyle = TextStyle(fontSize = 15.sp, lineHeight = 28.sp),
    /** 移动端输入框（硬下限 16sp） */
    val input: TextStyle = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    /** UI 说明 text-sm */
    val callout: TextStyle = TextStyle(fontSize = 14.sp, lineHeight = 21.sp),
    /** 侧栏/导航项 13.5sp */
    val navigation: TextStyle = TextStyle(fontSize = 13.5.sp, lineHeight = 18.sp),
    /** 分组标签 text-xs */
    val label: TextStyle = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium, lineHeight = 16.sp),
    /** 辅助信息（硬下限 12sp + tabular-nums） */
    val caption: TextStyle = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontFeatureSettings = "tnum"),
    /** 代码 */
    val monospace: TextStyle = TextStyle(fontSize = 13.sp, lineHeight = 20.sp),
)

private val LocalFlareMoColors = staticCompositionLocalOf { FlareMoLightColors }
private val LocalFlareMoRadii = staticCompositionLocalOf { FlareMoRadii() }
private val LocalFlareMoTypography = staticCompositionLocalOf { FlareMoTypography() }
private val LocalFlareMoMotion = staticCompositionLocalOf { FlareMoMotion() }

/** 全局主题入口：\`FlareMoTheme { ... }\` 包住整棵 UI 树。 */
@Composable
fun FlareMoTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val colors = if (darkTheme) FlareMoDarkColors else FlareMoLightColors
    CompositionLocalProvider(
        LocalFlareMoColors provides colors,
        LocalFlareMoRadii provides FlareMoRadii(),
        LocalFlareMoTypography provides FlareMoTypography(),
        LocalFlareMoMotion provides FlareMoMotion(),
    ) {
        // 把 Tone UI Pure Ink token 映射进 Material3，让 M3 组件也吃到同一套颜色。
        MaterialTheme(
            colorScheme = if (darkTheme) {
                darkColorScheme(
                    primary = colors.purePrimary,
                    onPrimary = colors.onPurePrimary,
                    background = colors.canvas,
                    onBackground = colors.ink,
                    surface = colors.surface,
                    onSurface = colors.ink,
                    surfaceVariant = colors.surfaceSubtle,
                    onSurfaceVariant = colors.inkMuted,
                    outline = colors.border,
                    error = colors.danger,
                    onError = colors.onDanger,
                )
            } else {
                lightColorScheme(
                    primary = colors.purePrimary,
                    onPrimary = colors.onPurePrimary,
                    background = colors.canvas,
                    onBackground = colors.ink,
                    surface = colors.surface,
                    onSurface = colors.ink,
                    surfaceVariant = colors.surfaceSubtle,
                    onSurfaceVariant = colors.inkMuted,
                    outline = colors.border,
                    error = colors.danger,
                    onError = colors.onDanger,
                )
            },
            content = content,
        )
    }
}

/** 取当前主题值的唯一入口。 */
object FlareMoTheme {
    val colors: FlareMoColors
        @Composable @ReadOnlyComposable get() = LocalFlareMoColors.current

    val radii: FlareMoRadii
        @Composable @ReadOnlyComposable get() = LocalFlareMoRadii.current

    val typography: FlareMoTypography
        @Composable @ReadOnlyComposable get() = LocalFlareMoTypography.current

    val motion: FlareMoMotion
        @Composable @ReadOnlyComposable get() = LocalFlareMoMotion.current
}
`;

if (process.argv.includes("--check")) {
  if (!existsSync(OUT_PATH)) {
    console.error(`✗ 缺少生成物：${OUT_PATH}`);
    process.exit(1);
  }
  const current = readFileSync(OUT_PATH, "utf8");
  if (current !== swift) {
    console.error(
      "✗ Theme.swift 与 tone.css / index.css 不一致，跑 node scripts/apple/gen-theme.mjs 重新生成",
    );
    process.exit(1);
  }
  if (existsSync(KT_OUT_PATH)) {
    if (readFileSync(KT_OUT_PATH, "utf8") !== kotlin) {
      console.error(
        "✗ Theme.kt 与 tone.css / index.css 不一致，跑 node scripts/apple/gen-theme.mjs 重新生成",
      );
      process.exit(1);
    }
    console.log("✓ Theme.swift 与 Theme.kt 都是最新的");
  } else {
    console.log("✓ Theme.swift 是最新的（Theme.kt 还没生成：Kotlin 工程未建）");
  }
  process.exit(0);
}

writeFileSync(OUT_PATH, swift, "utf8");
console.log(
  `✓ 已生成 ${OUT_PATH.replace(`${REPO}/`, "")} (${swift.length} 字节)`,
);

// Kotlin 工程还没建时（目录不存在）只提示不报错——生成器要能在骨架之前跑。
const ktDirectory = dirname(KT_OUT_PATH);
if (existsSync(ktDirectory)) {
  writeFileSync(KT_OUT_PATH, kotlin, "utf8");
  console.log(
    `✓ 已生成 ${KT_OUT_PATH.replace(`${REPO}/`, "")} (${kotlin.length} 字节)`,
  );
} else {
  console.log(
    `· 跳过 Theme.kt：${ktDirectory.replace(`${REPO}/`, "")} 还不存在`,
  );
}

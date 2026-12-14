/**
 * 样式层：Tone UI (TN-BRAND-111) 语义 token + 组件造型 class + 注入样式表。
 *
 * 两条规矩：
 *  1. 形状与状态（按钮、输入框、卡片、徽标、键帽、悬停/焦点/禁用）走 class（定义于 theme.js）；
 *  2. 版面（flex/grid/宽高/间距）走内联 style，颜色与圆角一律消费 `--tone-*` / `--fm-*` 变量，
 *     不写硬编码 `#hex` / `rgb()`。
 *
 * 主题（亮/暗）由 theme.js 里的 `--tone-*` 负责，深色跟随 DSH 的 `body[data-ds-dark-theme]`。
 */

import { THEME_CSS } from './theme.js'

/** 语义颜色 / 字体 / 圆角 / 阴影 token（全部指向 --tone-* / --fm-* 变量）。 */
export const C = {
  /* 墨色与画布表面 */
  text: 'var(--tone-ink)',
  textSecondary: 'var(--tone-ink-secondary)',
  textMuted: 'var(--tone-ink-muted)',
  textTertiary: 'var(--tone-ink-muted)',
  caption: 'var(--tone-ink-muted)',
  faint: 'var(--tone-ink-faint)',
  page: 'var(--tone-bg)',
  bgBase: 'var(--tone-bg-surface)',
  bgLayer1: 'var(--tone-bg-subtle)',
  bgLayer2: 'var(--tone-bg-subtle)',
  bgLayer3: 'var(--tone-bg-elevated)',
  bgHover: 'var(--tone-bg-subtle)',
  bgActive: 'var(--tone-bg-subtle)',

  /* 线条（发丝分隔 vs >=3:1 控件描边） */
  border: 'var(--tone-border)',
  borderSoft: 'var(--tone-border)',
  borderStrong: 'var(--tone-border-control)',

  /* Pure Ink 主层级 + 1% 功能点缀 */
  ink: 'var(--tone-ink)',
  inkSoft: 'var(--tone-bg-subtle)',
  accent: 'var(--tone-accent)',
  accentInk: 'var(--tone-accent-ink)',
  accentSoft: 'var(--tone-accent-soft)',
  onAccent: 'var(--tone-ink-on-accent)',
  primary: 'var(--tone-primary)',
  primarySoft: 'var(--tone-bg-subtle)',
  ring: 'var(--tone-ring)',

  success: 'var(--fm-success-emphasis)',
  warn: 'var(--fm-warning-emphasis)',
  danger: 'var(--fm-danger-emphasis)',
  info: 'var(--fm-info-emphasis)',
  link: 'var(--tone-accent-ink)',

  /* 字体与字号 */
  font: 'var(--tone-font-sans)',
  fontHeading: 'var(--tone-font-sans)',
  mono: 'var(--tone-font-mono)',
  contentSize: '14px',

  /* Apple G² 圆角阶梯 */
  radiusSm: 'var(--tone-radius-sm)',
  radiusMd: 'var(--tone-radius-md)',
  radiusLg: 'var(--tone-radius-md)',
  radiusXl: 'var(--tone-radius-lg)',
  radius2xl: 'var(--tone-radius-xl)',

  /* 投影 */
  shadowBorder: 'var(--tone-shadow-border)',
  shadowSoft: 'var(--tone-shadow-xs)',
  shadowCard: 'var(--tone-shadow-card)',
  shadowProminent: 'var(--tone-shadow-popover)',

  /* 动效 */
  durationFast: 'var(--tone-dur-micro)',
  easeSignal: 'var(--tone-ease-out)',
}

/**
 * Tone UI 字号阶梯：硬 >= 12px 下限，字重严格限定 400 / 500 / 600。
 */
export const T = {
  /* 页面大标题 H1 */
  h1: { fontSize: 20, lineHeight: '28px', fontWeight: 600 },
  /* 区域大标题 H2 */
  h2: { fontSize: 16, lineHeight: '24px', fontWeight: 600 },
  /* 卡片标题 */
  h3: { fontSize: 14, lineHeight: '20px', fontWeight: 500 },
  /* 栏目标签（500 字重，非全大写） */
  section: { fontSize: 12, lineHeight: '16px', fontWeight: 500 },
  /* 正文 */
  body: { fontSize: 14, lineHeight: '22px', fontWeight: 400 },
  /* 长文正文 */
  prose: { fontSize: 15, lineHeight: '26px', fontWeight: 400 },
  /* 辅助元数据（硬 12px 下限） */
  caption: { fontSize: 12, lineHeight: '18px', fontWeight: 400 },
  /* 紧凑元数据（与 Tone UI 12px 下限对齐） */
  micro: { fontSize: 12, lineHeight: '18px', fontWeight: 400 },
}

/** 常用组合。 */
export const S = {
  /** 顶部工具栏 / 底栏发丝分割。 */
  hairline: `1px solid ${C.border}`,
  /** 卡片内联基础（复杂卡片直接使用 className="fm-card"）。 */
  card: {
    background: C.bgBase,
    borderRadius: C.radiusXl,
    boxShadow: 'var(--tone-shadow-border), var(--tone-specular-top), var(--tone-shadow-xs)',
    padding: 16,
  },
  /** 表单项块。 */
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  label: {
    ...T.caption,
    fontWeight: 500,
    color: C.textSecondary,
  },
  hint: {
    ...T.caption,
    color: C.caption,
    lineHeight: '18px',
  },
  /** 两行截断。 */
  clamp2: {
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  clamp3: {
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  /** 右栏小标题。 */
  sectionTitle: {
    ...T.section,
    margin: '0 0 8px',
    color: C.textSecondary,
  },
  /** 只读信息行。 */
  infoRow: {
    display: 'flex',
    gap: 8,
    ...T.caption,
    lineHeight: '20px',
  },
  infoLabel: {
    flex: '0 0 72px',
    color: C.textSecondary,
  },
  infoValue: {
    color: C.text,
    overflowWrap: 'anywhere',
  },
  /** 段落按钮组。 */
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  /** 标签胶囊（>= 12px 下限）。 */
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    minHeight: 22,
    padding: '0 8px',
    borderRadius: 999,
    background: C.bgLayer1,
    color: C.textSecondary,
    fontSize: 12,
    lineHeight: '22px',
    whiteSpace: 'nowrap',
  },
}

/** 注入到 document.head 的样式表（<style id="dsh-flaremo-styles">）。 */
export const CSS = THEME_CSS

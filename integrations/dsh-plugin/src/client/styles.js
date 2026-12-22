/**
 * 样式层：Tone UI (TN-BRAND-111) 语义 token + 注入样式表。
 *
 * 形状与状态走 class（定义于 theme.css）；版面内联 style 仅消费 `--tone-*` / `--fm-*` 变量。
 */

import { THEME_CSS } from './theme.js'

/** 语义颜色 / 字体 / 圆角 token（全部指向 --tone-* / --fm-* 变量）。 */
export const C = {
  text: 'var(--tone-ink)',
  textSecondary: 'var(--tone-ink-secondary)',
  textMuted: 'var(--tone-ink-muted)',
  bgBase: 'var(--tone-bg-surface)',
  bgLayer1: 'var(--tone-bg-subtle)',
  border: 'var(--tone-border)',
  success: 'var(--fm-success-emphasis)',
  danger: 'var(--fm-danger-emphasis)',
  font: 'var(--tone-font-sans)',
  mono: 'var(--tone-font-mono)',
  contentSize: '14px',
  radiusMd: 'var(--tone-radius-md)',
}

/** Tone UI 字号阶梯：硬 >= 12px 下限，字重严格限定 400 / 500 / 600。 */
export const T = {
  h2: { fontSize: 16, lineHeight: '24px', fontWeight: 600 },
  h3: { fontSize: 14, lineHeight: '20px', fontWeight: 500 },
  body: { fontSize: 14, lineHeight: '22px', fontWeight: 400 },
  caption: { fontSize: 12, lineHeight: '18px', fontWeight: 400 },
}

/** 常用内联组合。 */
export const S = {
  infoRow: {
    display: 'flex',
    gap: 8,
    ...T.caption,
    lineHeight: '20px',
  },
}

/** 注入到 document.head 的样式表（<style id="dsh-flaremo-styles">）。 */
export const CSS = THEME_CSS

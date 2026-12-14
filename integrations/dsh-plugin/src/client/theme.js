/**
 * FlareMo Tone UI (TN-BRAND-111) 设计系统 —— DSH 插件客户端样式表拼装入口。
 *
 * 样式主体位于 `./theme.css`（纯 CSS，可直接参与静态合规审计），这里仅把
 * 本地打包的拉丁无衬线子集 `.woff2`（esbuild dataurl loader）拼成 `@font-face`
 * 后一并导出为 `THEME_CSS`。
 */

import geistLatinUrl from './assets/geist-latin-wght-normal.woff2'
import baseThemeCss from './theme.css'

/** 自托管拉丁无衬线子集（以 data URI 内联进客户端单 bundle，零外链）。 */
const FONT_FACE_CSS = `
@font-face {
  font-family: "Tone Sans";
  font-style: normal;
  font-weight: 400 600;
  font-display: swap;
  src: url(${geistLatinUrl}) format("woff2");
}
`

export const TOKEN_CSS = baseThemeCss

/** 注入到 document.head 的完整样式表（自托管字体 + Tone UI token 与组件造型）。 */
export const THEME_CSS = `${FONT_FACE_CSS}${baseThemeCss}`

/**
 * FlareMo Tone UI (TN-BRAND-111) 设计系统 —— DSH 插件客户端样式表入口。
 *
 * 样式主体位于 `./theme.css`（纯 CSS，构建期由 esbuild 压缩后内联进客户端单 bundle）。
 * 工作台主体在 iframe 内加载 FlareMo 网页端自带字体；此处薄壳仅承担连接引导与设置页，
 * 沿用宿主/系统无衬线字体栈，不再把 38KB 拉丁 woff2 以 data URI 打进客户端 bundle。
 */

import baseThemeCss from './theme.css'

export const TOKEN_CSS = baseThemeCss

/** 注入到 document.head 的完整样式表（Tone UI token 与薄壳组件造型）。 */
export const THEME_CSS = baseThemeCss

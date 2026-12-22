/**
 * 图标：全部 16×16 线性 SVG，`currentColor` 跟随主题。
 *
 * `FlareMoIcon` 是左栏入口的图标，签名必须是 ({ size, active }) —— ui-sidebar 的
 * `sidebar.panellist` 注册项会把要求的边长和选中态传进来（官方类型
 * SidebarPanelIconOwnerProps）。其余图标供连接引导薄壳使用。
 */

import React from 'react'

function Glyph({ size = 16, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

/**
 * 左栏「笔记」入口图标：一张折角便笺 + 右上角一枚火花（flare）。
 * @param {{ size?: number, active?: boolean }} props - sidebar icon share.
 * @returns {React.ReactElement} the glyph.
 */
export function FlareMoIcon({ size = 16 }) {
  return (
    <Glyph size={size}>
      <path d="M3 2.75h6.5L13 6.25v7H3z" />
      <path d="M9.5 2.75v3.5H13" />
      <path d="M5 8.5h6M5 11h4" />
      <path d="M13.6 1.2l.45 1.15L15.2 2.8l-1.15.45L13.6 4.4l-.45-1.15L12 2.8l1.15-.45z" strokeWidth={1} />
    </Glyph>
  )
}

/** 引导空态十字星。 */
export function IconSparkle({ size = 16 }) {
  return (
    <Glyph size={size}>
      <path d="M8 1.8l1.35 3.6L13 6.8l-3.65 1.35L8 11.8 6.65 8.15 3 6.8l3.65-1.4z" />
      <path d="M12.6 10.6l.55 1.45 1.45.55-1.45.55-.55 1.45-.55-1.45L10.6 12.6l1.45-.55z" strokeWidth={1} />
    </Glyph>
  )
}

/** 刷新 / 重新检查连接。 */
export function IconRefresh({ size = 16 }) {
  return (
    <Glyph size={size}>
      <path d="M13 6.5A5.2 5.2 0 1 0 13.2 9" />
      <path d="M13 2.6v3.9H9.1" />
    </Glyph>
  )
}

/** 返回工作台左箭头。 */
export function IconChevronLeft({ size = 16 }) {
  return (
    <Glyph size={size}>
      <path d="M9.8 3.4L5.2 8l4.6 4.6" />
    </Glyph>
  )
}

# FlareMo 设计系统（Tone UI · TN-BRAND-111）

**产品设计原则：简约不简单，克制不放肆。**

FlareMo 统一采用 **Tone UI（TN-BRAND-111 v12.0）** 设计系统（唯一规范源：`https://tonenote.chendahuang.com`）：界面保持安静，**90% Radix Sand 暖中性画布与表面**承载阅读与书写，**9% Pure Ink 单色墨灰层级**承担主操作与信息层次，**最多 1% 功能点缀色**用于关键品牌标识与状态强调。

## 五条不可违背的视觉红线

1. **90 / 9 / 1 Radix Sand × Pure Ink**：`--tone-bg` 画布（亮 `#f7f7f5` / 暗 `#111110`）托起 `--tone-bg-surface` 卡片（亮 `#ffffff` / 暗 `#191918`），嵌套/内凹区域用 `--tone-bg-subtle`（亮 `#f2f2ef` / 暗 `#141413`）。严禁残留 Tailwind 默认冷灰/纯白色板（`bg-white`、`text-gray-*`、`border-slate-*`、`bg-zinc-*`）或在业务样式里散写硬编码 `#hex`/`rgb()`。
2. **排版硬下限与文案瘦身（Copy Diet）**：
   - 全站文本硬下限 **`>= 12px`**（禁用 `< 12px` 与废弃 `--tone-text-2xs`）；
   - 字重严格限定 **`400 / 500 / 600`** 三档（禁止正文与 UI 使用 `700–900` 粗体）；
   - 严禁全大写宽字距微标签（`uppercase tracking-wider/widest`）、`01 ·` 编号前缀、`<p className="text-xs">` 说明副标题以及解释性废话（“在这里管理您的…”）。
3. **留白优先，拒绝嵌套线框**：
   - 严禁卡片套卡片的双重边框（`.tone-app` 下嵌套卡片自动退回无边框 `--tone-bg-subtle`）；
   - 纯 CSS 玻璃材质（`ToneGlass`）**只用于浮层**（吸顶栏、Dialog、Popover、命令面板），普通卡片/侧栏/表格一律不透明中性表面，并支持 `data-tone-surface="solid"` 与 `prefers-reduced-transparency` 降级；
   - 矩形控件与容器采用 **Apple G² 连续曲率圆角**（`--tone-radius-sm/md/lg/xl`: `6 / 10 / 16 / 22px`，`--tone-corner-shape: superellipse(1.75)`），胶囊与头像保持真圆（`round`）。
4. **语义 Token 与真实控件**：应用根挂载 `.tone-app`，基础样式来自本地化部署的 `tone.css` + `tailwind-v4.css`；React 交互原语基于 `@base-ui/react` 的 `render` prop（**零 `@radix-ui/*`、零 `asChild`**）。
5. **触觉物理动效与无障碍**：
   - 统一双环 `:focus-visible`（`.tone-focus` / `--tone-shadow-focus`）；
   - 严禁 `transition-all`，显式声明过渡属性；常规动效 `<= 250ms` 且退出快于进入；
   - 所有 Enter 提交输入框必须守卫 CJK 输入法 `e.nativeEvent.isComposing`；
   - 彩色实底严格配 `--tone-ink-on-accent`（禁止用会反色的 `--tone-ink-on-primary`）；控件描边满足 WCAG 1.4.11 `>= 3:1`（`--tone-border-control`），正文满足 WCAG AA `>= 4.5:1`。

## 产品结构

- **搜索只有一个入口**：⌘K 命令面板。宽屏页头是输入框形态按钮，窄屏是放大镜图标，两者打开同一面板；已生效查询由时间线上方筛选条承担清除。
- **文章只从「文章」页开始写**：输入框全屏按钮打开同一条记录的全屏版本，没有标题栏。
- **侧栏决定「去哪」，页头决定「看哪些」**：长期存在、会「去」的页面放侧栏（记录、回顾、待办、文章、归档、回收站）；临时缩小当前列表、用完即清的条件放页头（空间筛选 `ScopeSwitcher`、搜索）。

## 色彩与明暗双态

主应用 token 定义在 `apps/web/src/styles/tone.css`、`apps/web/src/styles/tailwind-v4.css` 与 `apps/web/src/index.css`（`.dark` 切换暗色，桥接 `[data-accent]` 多主题色阶）。

| 语义角色 | Tone Token | Light | Dark | 用途 |
| :--- | :--- | :--- | :--- | :--- |
| 画布（90%） | `--tone-bg` | `#f7f7f5` | `#111110` | 页面底色 |
| 卡片 / 面板 | `--tone-bg-surface` | `#ffffff` | `#191918` | 抬升表面（无噪点纸纹） |
| 嵌套 / 内凹 | `--tone-bg-subtle` | `#f2f2ef` | `#141413` | 代码块、卡片内子区、浅底 |
| 主墨色 | `--tone-ink` | `#1a1a17` | `#f0f0ec` | 标题、正文、激活项 |
| 次墨色 | `--tone-ink-secondary` | `#383733` | `#d2d0c9` | 导航、标签、表单 label、表头 |
| 辅助墨色 | `--tone-ink-muted` | `#504f4a` | `#b3b1a9` | 时间戳、计数、次要元信息 |
| 弱提示墨色 | `--tone-ink-faint` | `#63625d` | `#929088` | placeholder、静默图标 |
| 发丝分隔 | `--tone-border` | `#e6e6e1` | `#252522` | 列表分隔、表格横线 |
| 控件描边 | `--tone-border-control` | `#8f8d86` | `#696760` | 输入框/描边按钮（`>= 3:1`） |
| 主行动色（9%） | `--tone-primary` | `#1a1a17` | `#f0f0ec` | 默认单色主 CTA |
| 主行动文字 | `--tone-ink-on-primary` | `#fdfdfc` | `#111110` | 仅用于 `--tone-primary` 实底 |
| 功能点缀（<=1%） | `--tone-accent` | `#cc3a1d` / `var(--brand-500)` | `#c43519` / `var(--brand-400)` | 关键点缀、品牌印记、置顶 |
| 点缀文字 | `--tone-ink-on-accent` | `#ffffff` | `#ffffff` | 彩色实底文字（不随明暗反转成暗墨） |
| 危险 / 错误 | `--tone-danger` | `#ce2d32` | `#e5484d` | 错误、破坏性确认 |

- **暗色层级**：亮色使用暖调 Shadow-Border（`--tone-shadow-border` + `--tone-shadow-card`）；暗色通过单调表面明度阶梯（`#111110 → #141413 → #191918 → #222220`）叠加 `1px` 顶部高光（`--tone-specular-top`）区分层级。
- **状态色双文字口径**：实心底使用对应 `-foreground` / `--tone-ink-on-accent`；10%–18% 浅底提示条/徽标使用 `success-emphasis` / `warning-emphasis` / `info-emphasis`，确保亮暗双态对比度达标。严禁双层变淡（不要对 `--tone-ink-muted` / `--tone-ink-faint` 再叠 `opacity-*`）。

## 字体与排版

- **全站无衬线自托管字体栈**（严禁外链 `tonenote.chendahuang.com/fonts/*`，产品 UI 禁用衬线 / 宋体 / `Cal Sans`）：
  - 拉丁主字体：本地自托管 Geist Variable / Inter Variable；
  - CJK 按语言域分派（`:root` / `:root:lang(ja)` / `:root:lang(ko)` / `:lang(zh)`），中/日/韩各取原生无衬线字形，阿拉伯语回退本地自托管 Noto Sans Arabic；
  - 等宽字体（`--tone-font-mono`）：**仅用于**代码、CLI 命令、路径、色值、`<kbd>`、配对码/OTP 与日志；普通数字（统计、日期、金额、百分比）必须使用 `font-sans` + `tabular-nums`。
- **字号与字重阶梯**：
  - Display / 统计大数：`24px+`，`font-semibold (600)`，`tabular-nums`；
  - 页面主标题（H1）：`20px–26px`，`font-semibold (600)`；
  - 区域/弹窗标题（H2）：`16px–20px`，`font-semibold (600)`；
  - 表单标签 / 按钮 / 激活 tab / 复合选项：`font-medium (500)`；
  - 正文（`15px / 1.75`）、单行开关/复选框/列表行/表格单元格：`font-normal (400)`；
  - 徽标、`<kbd>`、时间戳等紧凑元信息：**硬下限 `12px`**。
- **中英混排与字距**：`html` 开启 `text-autospace: normal` 与 `text-spacing-trim: normal`。负字距（`--tone-tracking-display` / `--tone-tracking-heading`）仅用于拉丁语系，`:lang(zh/ja/ko)` 与 `[dir="rtl"]` 归零为 `0em`（写在 `@layer base` 之外以压过工具类）。

## 动效与交互

- 时长阶梯：`--tone-dur-press-in`（90ms）/ `--tone-dur-micro`（110ms）/ `--tone-dur-control`（160ms）/ `--tone-dur-press-out`（200ms）/ `--tone-dur-surface`（220ms）；仅动 `transform` / `opacity` / 显式颜色与阴影属性，禁止 `transition-all`。
- 遵循 5 层媒体查询韧性：`prefers-reduced-motion`、`prefers-reduced-transparency`、`prefers-contrast: more`、`forced-colors: active` 与 `@media print`。
- 骨架屏统一 shimmer（禁用 `animate-pulse`）；破坏性操作需二次确认（AlertDialog，禁用 `window.confirm`）；查询失败使用带重试的错误态，不可静默退回空态。

## 多端与次级界面同步

所有 Web、SSR、插件与原生表面共用同一套 Tone UI（TN-BRAND-111）视觉基准：

1. **官网（`apps/site/`）**：接入本地化 `tone.css` + `tailwind-v4.css` 与 `.tone-app` 根类，与主应用共享 Radix Sand × Pure Ink、Apple G² 圆角与 8 语种文案瘦身口径。
2. **公开阅读页与交易邮件（`apps/worker/`）**：
   - `/share/:token`、`/article/:slug` 与 404 失效页样式统一维护在 `apps/worker/src/routes/paper-page-styles.ts`，零 JS、零外链字体，内联声明 `--tone-*` 亮/暗双态（响应 `prefers-color-scheme: dark` 与 `.dark`/`[data-theme="dark"]`），`body.tone-app` 承载无衬线阅读排版、无嵌套边框代码块与双环 `:focus-visible`。
   - 交易邮件（`apps/worker/src/email.ts`）采用 Radix Sand 卡片与 Pure Ink 主按钮，内置高对比度十六进制兜底并叠加 `--tone-*` 变量。
3. **DSH 客户端插件（`integrations/dsh-plugin/`）**：
   - 样式定义在 `src/client/theme.css`（经 `src/client/theme.js` 与本地 `.woff2` 拼装进单 bundle），严格作用域于 `.dsh-flaremo-root.tone-app`，跟随 DSH 宿主 `body[data-ds-dark-theme]` 切换暗色；全量遵守 `>= 12px`、零嵌套线框、双环焦点与 CJK IME `isComposing` 守卫。
4. **分享卡片插件（`plugins/official/`、`plugins/community/`）**：
   - 沙箱卡（`sandbox-demo/cards/stamp/index.html`）与内置声明式卡片（`flaremo-cards/cards/*.json`、`kosx-pack/cards/editorial.json`）统一对齐 `>= 12px` 字号下限、`400/500/600` 字重、无全大写微标签与 Radix Sand 亮暗色板，同时保持插件平台 v1 契约不变（`pnpm plugin:check` 与 `pnpm plugins:build` 验证）。
5. **原生端（Apple SwiftUI & Kotlin Compose）**：
   - `scripts/apple/gen-theme.mjs` 以 `apps/web/src/index.css` 为唯一真源生成 `Theme.swift` 与 `Theme.kt`（`pnpm apple:theme` / `pnpm apple:theme:check`）。

## 文案规范

- 中文使用全角标点与 `…`；英文使用 sentence case；动作按钮采用明确「动词 + 对象」（如「保存变更」「移除实例」），避免含糊的「确定 / Submit」。
- 产品内统一称「记录 / note」，避免混用「便签 / memo」（代码标识符除外）。
- 空状态只保留一句事实描述 + 一个明确主动作；报错说明「发生了什么 + 原因 + 如何处理」。
- 性能宣称全站单一口径（sub-100ms），禁用「永不 / 终生 / 最优解」等绝对化词。
- 上线前通过离线门禁 `node ~/.agents/skills/tone-ui/scripts/tone.mjs audit <dir> --align --receipt` 验证 `MUST: 0` 且零未迁移界面文件。

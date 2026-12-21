# AuraDesk — 跨平台 macOS 风格桌面应用设计文档 (`design.md`)

> **版本**：v0.1（架构与 UI 设计稿，待确认后进入第一版实现）  
> **定位**：原创 macOS-inspired 单窗口虚拟桌面应用（Windows 10/11 优先，兼容 macOS）  
> **技术栈**：Electron + React + TypeScript + Vite（`electron-vite`）+ CSS Modules（Design Tokens）+ Zustand + Lucide React + 原创 SVG

---

## 1. 目标与范围

### 1.1 产品目标
构建一个启动即进入的**单窗口 macOS 风格桌面体验应用（代号 AuraDesk）**，优先针对 Windows 10/11 优化无边框窗口、DPI 缩放、毛玻璃性能与安装包体验，同时保持 macOS 兼容。打开应用后呈现完整的桌面工作区：顶部动态菜单栏、桌面图标、底部悬浮 Dock、可拖拽与缩放的内部应用窗口、红黄绿窗口控制按钮、焦点与层级调度、最小化/恢复动画，以及可持久化的深浅色主题。

### 1.2 功能范围（v1 严格控界）
规模严格收敛为 **1 个桌面宿主 + 3 个内置应用**：

| 模块 | 原创名称 | 核心能力 |
| :--- | :--- | :--- |
| **桌面环境** | AuraDesk Desktop | 顶部动态菜单栏、桌面图标（双击打开/键盘选中）、底部悬浮 Dock（打开/聚焦/恢复/运行指示点）、多窗口管理（拖拽/8向缩放/焦点/层级/最小化/最大化）、深浅色主题切换、本地持久化 |
| **内置应用 1** | **文件（Files）** | 模拟虚拟文件系统（内存 + 本地 JSON 持久化，非真实磁盘），支持侧边栏目录导航（常用/文稿/图片/下载/废纸篓）、网格与列表视图切换、搜索过滤、面包屑路径、右侧文件预览栏、新建虚拟文件夹/重命名/移至废纸篓/还原；双击 `.md`/`.txt` 文稿可联动在「备忘录」打开 |
| **内置应用 2** | **备忘录（Notes）** | 双栏结构（搜索+列表栏 / 编辑区），支持新建、删除、置顶、关键词搜索、标题与正文编辑、字数与更新时间统计，数据自动防抖持久化到 `userData` JSON |
| **内置应用 3** | **系统设置与关于（Settings）** | 左侧分组导航：① 外观（浅色/深色主题、原创壁纸切换、强调色、透明与动效开关）；② 桌面与窗口（Dock 放大动效开关、启动时恢复内部窗口开关、重置窗口布局）；③ 关于（原创设计声明、版本与 Electron/React/Chrome 运行时信息、重置全部本地数据） |

### 1.3 版权与原创合规红线
- **零 Apple 资产**：不使用 Apple Logo、SF Symbols、原版 macOS 壁纸、原版 Finder/Notes/Settings 图标或任何截图。
- **原创品牌与图标**：左上角系统徽标采用原创几何棱镜 SVG（AuraDesk 图标）；UI 控件图标使用 `lucide-react`；桌面与 Dock 应用图标采用自绘圆角矩形（Squircle）渐变矢量 SVG；壁纸为内置原创程序化网格渐变 SVG/CSS。
- **明确非官方声明**：在「系统设置 → 关于」中清晰注明本项目为独立原创的跨平台桌面原型，与 Apple Inc. 无任何关联。

---

## 2. 视觉规范

### 2.1 设计语言：Daylight Frosted & Midnight Slate
- **质感层次**：以半透明毛玻璃（`backdrop-filter: blur(18px) saturate(160%)`）、1px 内高光描边（Inner Highlight）和柔和双层阴影构建空间深度。
- **材质克制**：为保障 Windows 10/11 上稳定 60fps，仅对顶部菜单栏、底部 Dock、窗口标题栏与侧边栏启用 `backdrop-filter`，主内容滚动区使用高不透明度纯色/微透表面，并提供“减弱透明与动效”开关。

### 2.2 色彩 Design Tokens（CSS Custom Properties）

```css
/* :root[data-theme="light"] — Daylight Frosted */
--bg-window: rgba(248, 249, 252, 0.94);
--bg-sidebar: rgba(236, 240, 246, 0.72);
--bg-menubar: rgba(246, 247, 250, 0.74);
--bg-dock: rgba(246, 247, 250, 0.52);
--bg-elevated: #ffffff;
--bg-hover: rgba(15, 23, 42, 0.06);
--bg-selected: rgba(37, 99, 235, 0.14);

--text-primary: #14181f;
--text-secondary: #525c6b;
--text-muted: #8490a3;
--text-on-accent: #ffffff;

--border-subtle: rgba(15, 23, 42, 0.09);
--border-glass-inner: rgba(255, 255, 255, 0.65);
--border-window: rgba(15, 23, 42, 0.14);

--accent-blue: #2563eb;     /* 默认强调色（支持 4 种原创色板切换） */
--accent-violet: #7c3aed;
--accent-emerald: #059669;
--accent-amber: #d97706;

--shadow-window-active: 0 22px 48px rgba(15, 23, 42, 0.22), 0 4px 12px rgba(15, 23, 42, 0.08);
--shadow-window-inactive: 0 10px 26px rgba(15, 23, 42, 0.11), 0 2px 6px rgba(15, 23, 42, 0.05);
--shadow-dock: 0 14px 36px rgba(15, 23, 42, 0.18);

/* :root[data-theme="dark"] — Midnight Slate */
--bg-window: rgba(30, 33, 40, 0.95);
--bg-sidebar: rgba(24, 27, 34, 0.76);
--bg-menubar: rgba(22, 25, 31, 0.72);
--bg-dock: rgba(32, 36, 45, 0.56);
--bg-elevated: #282c36;
--bg-hover: rgba(255, 255, 255, 0.08);
--bg-selected: rgba(96, 165, 250, 0.22);

--text-primary: #f1f5f9;
--text-secondary: #a8b3c4;
--text-muted: #6e7b8f;
--text-on-accent: #ffffff;

--border-subtle: rgba(255, 255, 255, 0.09);
--border-glass-inner: rgba(255, 255, 255, 0.14);
--border-window: rgba(0, 0, 0, 0.48);

--shadow-window-active: 0 26px 56px rgba(0, 0, 0, 0.52), 0 6px 16px rgba(0, 0, 0, 0.30);
--shadow-window-inactive: 0 12px 28px rgba(0, 0, 0, 0.32), 0 2px 8px rgba(0, 0, 0, 0.20);
--shadow-dock: 0 18px 42px rgba(0, 0, 0, 0.46);
```

### 2.3 红黄绿窗口按钮（Traffic Lights）规范
- **尺寸**：内部虚拟窗口 `12px × 12px`（间距 `8px`，热区扩大到 `16px × 16px` 便于点击）；宿主菜单栏控制组 `11px × 11px`（间距 `7px`）。
- **色值**：
  - 关闭（红）：`#FF5F57`，描边 `#E0443E`
  - 最小化（黄）：`#FEBC2E`，描边 `#D89E24`
  - 最大化/还原（绿）：`#28C840`，描边 `#1AAB29`
  - 非焦点窗口失活态：统一降饱和为 `rgba(140, 148, 160, 0.32)`；鼠标悬停在红黄绿组上或键盘聚焦时立即恢复三色并显示内部极细自绘 SVG 符号（`×`、`−`、`+`/`⤢`）。

### 2.4 排版、圆角与间距体系
- **字体栈（100% 离线，零外部字体加载）**：
  - Sans：`ui-sans-serif, 'Segoe UI Variable', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Microsoft YaHei UI', 'PingFang SC', sans-serif`
  - Mono：`ui-monospace, 'Cascadia Code', 'Consolas', 'SF Mono', monospace`
- **字号层级**：菜单栏 `13px`（应用名 `600`，普通项 `500`）；窗口标题 `13px/600`；正文 `13.5px`；辅助信息/状态栏 `11.5px`。
- **圆角体系**：应用窗口 `12px`；Dock 底座 `18px`；Dock 应用图标 `11px`；下拉菜单/浮层 `10px`；按钮与列表选中项 `6px`。

### 2.5 原创壁纸与图标策略
- **内置 3 套原创矢量渐变壁纸**（每套均包含浅色与深色配对版本，通过纯 CSS 多层径向渐变 + 轻量内联 SVG 噪点纹理渲染，零外部图片体积、任意 DPI 清晰）：
  1. **极光薄雾（Aurora Mist）**：默认，柔蓝/靛青/晨曦粉（深色态为深海靛蓝与极光青）。
  2. **沙丘晨光（Dune Horizon）**：暖杏/柔橙/暮紫几何弧线层次。
  3. **林雾青岚（Alpine Dusk）**：冷松绿/青灰/银白极简层次。
- **原创应用图标（3 个自绘 Squircle SVG）**：
  - 「文件」：双层折叠青蓝文件夹与微光折角。
  - 「备忘录」：暖琥珀页眉 + 奶油纸张线条便签。
  - 「系统设置」：磨砂银灰底板 + 极简双滑块/齿轮组合几何图形。

### 2.6 分辨率与安全区布局预算（1440×900 & 1280×720）
为确保两个验收分辨率下绝对无溢出、无遮挡、无错位，定义刚性布局预算：

| 区域 | 尺寸 / 规则 | 1440×900 可用空间 | 1280×720 可用空间 |
| :--- | :--- | :--- | :--- |
| **宿主窗口最小尺寸** | `minWidth: 1024`, `minHeight: 640`（默认启动 `1360×820`，按屏占比自动 clamp） | 适配 | 适配 |
| **顶部菜单栏** | 固定高度 `32px`，`z-index: 900` | `1440 × 32` | `1280 × 32` |
| **底部 Dock 保留区** | Dock 本体 `58px` + 底部间距 `8px` + 上方安全间距 `8px` = `74px`，`z-index: 950` | `1440 × 74` | `1280 × 74` |
| **桌面安全工作区** | `top: 32px`, `bottom: 74px`, `left: 0`, `right: 0` | **`1440 × 794`** | **`1280 × 614`** |
| **桌面图标列** | 右上角纵向排列（`88×88px` 槽位，间距 `12px`，右边距 `16px`），4 个图标总高 `388px` | 无滚动/无碰撞 | `388 < 614`，无碰撞 |
| **默认应用窗口尺寸** | 文件 `760×490`（最小 `540×360`）；备忘录 `700×470`（最小 `480×340`）；设置 `660×460`（最小 `520×360`） | 完全容纳 | `490 < 614`，完全容纳 |

---

## 3. 窗口与 Dock / 菜单栏交互

### 3.1 双层窗口模型：外层 Electron 宿主 vs 内部虚拟应用窗口
本项目采用“单 Electron 无边框窗口承载完整虚拟桌面”的架构，清晰区分两层窗口控制避免交互冲突：

1. **外层 Electron 宿主窗口（Host Window）**：
   - `frame: false`（Windows 优先无边框），顶部菜单栏充当自定义标题栏。
   - 菜单栏中央弹性空白区域设置 `-webkit-app-region: drag`，双击空白处切换宿主窗口最大化/还原；所有可交互按钮、菜单项、系统状态控件设置 `-webkit-app-region: no-drag`。
   - **宿主红黄绿按钮位置（已确认）**：位于顶部菜单栏**最左侧**，按经典顺序排列为 `[红: 关闭] [黄: 最小化] [绿: 最大化/还原]`，右侧通过细竖线与品牌棱镜徽标和动态应用菜单隔开（悬停显符号 + 完整 `aria-label` 如「关闭 AuraDesk」「最小化 AuraDesk 窗口」「最大化/还原 AuraDesk 窗口」），通过 IPC 控制真实 Electron `BrowserWindow`。
2. **内部虚拟应用窗口（Virtual App Windows）**：
   - 位于桌面工作区内，每个窗口拥有独立的自定义标题栏（高度 `38px`），**左上角**固定放置经典顺序的 `[红: 关闭] [黄: 最小化到 Dock] [绿: 最大化/还原至工作区]`。
   - 双击内部窗口标题栏空白处可切换工作区最大化/还原。

### 3.2 顶部菜单栏动态上下文规则
- 顶部菜单栏随 `activeWindowId` 实时切换：
  - 当有内部窗口处于焦点时，显示对应应用名及专属菜单（**文件 / 备忘录 / 系统设置**）。
  - 当点击桌面空白区域或所有窗口均关闭/最小化时，`activeWindowId = null`，菜单栏自动切回 **AuraDesk（桌面）** 菜单。
- **菜单交互细节**：
  - 单击菜单项展开下拉菜单；展开状态下鼠标滑过相邻顶级菜单自动切换展开（经典菜单栏联动体验）；点击外部或按 `Esc` 关闭。
  - 下拉菜单中的每项操作均为真实可执行命令（而非静态摆设），例如：
    - 品牌菜单（棱镜徽标）：关于 AuraDesk、系统设置…、切换深/浅色主题、重置窗口布局、退出 AuraDesk。
    - 备忘录菜单：新建备忘录（`Ctrl+N`）、置顶当前备忘录、删除当前备忘录、插入清单项。
    - 文件菜单：新建文件夹、切换图标/列表视图、显示/隐藏预览栏、清空废纸篓。
    - 窗口菜单：最小化、最大化/还原、平铺排列所有打开窗口、关闭当前窗口。

### 3.3 窗口管理状态机

每个内置应用（v1 为单实例，数据结构按 `windowId` 预留多实例扩展）遵循以下生命周期状态机：

```mermaid
stateDiagram-v2
    [*] --> closed

    closed --> normal: "openApp (Dock/桌面图标/菜单)"
    normal --> maximized: "点击绿灯 / 双击标题栏"
    maximized --> normal: "点击绿灯 / 双击标题栏 / 拖拽标题栏脱离"

    normal --> minimized: "点击黄灯 / Ctrl+M / Dock点击已聚焦项"
    maximized --> minimized: "点击黄灯 / Ctrl+M / Dock点击已聚焦项"

    minimized --> normal: "点击Dock图标 (restoreMode=normal)"
    minimized --> maximized: "点击Dock图标 (restoreMode=maximized)"

    normal --> closed: "点击红灯 / Esc / Ctrl+W"
    maximized --> closed: "点击红灯 / Esc / Ctrl+W"
    minimized --> closed: "菜单关闭 / 重置"
```

**关键状态转换规则**：
- **焦点与 Z-Index 调度**：
  - 维护有序数组 `windowOrder: AppId[]`（末尾为最顶层），渲染时动态映射为 `zIndex = 10 + index`，彻底避免 z-index 无限递增溢出，且始终低于菜单栏（`900`）和 Dock（`950`）。
  - 在窗口任意区域按下鼠标（`onPointerDown` 捕获阶段）立即触发 `focusWindow(id)` 将其移至数组末尾。
  - 当当前焦点窗口被**关闭**或**最小化**时，自动将焦点转移给 `windowOrder` 中剩余最顶层的可见（`normal | maximized`）窗口；若无可见窗口，则 `activeWindowId = null`（桌面获焦）。
- **拖拽与 8 方向缩放（目标 60fps）**：
  - **拖拽**：在窗口标题栏（非按钮区域）使用 Pointer Events（`setPointerCapture`），拖拽过程中通过 `requestAnimationFrame` 直接更新 DOM `transform: translate3d(x, y, 0)`，不触发 React 全树重渲染；若在 `maximized` 态拖拽，自动按鼠标横向比例还原为 `normal` 尺寸并跟随指针；松手（`pointerup`）时将最终坐标 commit 到 Zustand 并触发防抖持久化。
  - **边界约束（Clamp）**：窗口顶部不可越过菜单栏下沿（`y >= 0` 相对工作区），左右与底部至少保留 `120px × 38px` 标题栏可见，防止窗口被拖出视口丢失。当宿主窗口尺寸变化（如 `1440×900` 缩放为 `1280×720`）时，自动重新 clamp 所有非最小化窗口的坐标与尺寸。
  - **8 方向缩放**：窗口四周内置 4 条隐形边热区（`6px` 宽）和 4 个角热区（`12×12px`），缩放时强制遵守每个应用的 `minWidth`/`minHeight` 与工作区边界。
- **最小化 / 恢复动效**：
  - 读取目标应用在 Dock 对应图标的 `DOMRect` 中心点，使用纯 GPU 合成属性（`transform: translate3d(...) scale(0.18)` + `opacity: 0`、`220ms cubic-bezier(0.32, 0.72, 0, 1)`）执行缩放飞入/飞出动画，结束时再切换显隐状态，杜绝布局重排。

### 3.4 Dock 与桌面图标交互
- **Dock 结构**：居中悬浮玻璃胶囊，包含 3 个固定内置应用图标 + 细竖分隔线 + 主题快捷切换按钮（或废纸篓快捷入口，点击直达文件管理器的「废纸篓」视图）。
- **Dock 点击逻辑**：
  1. 应用处于 `closed` → 打开并聚焦（伴随轻微弹跳反馈）。
  2. 应用处于 `minimized` → 从 Dock 位置动画恢复至原 `restoreMode` 并聚焦。
  3. 应用可见但非焦点 → 提升至顶层并聚焦。
  4. 应用已处于顶层焦点 → 最小化到 Dock（提升单点击切换效率）。
- **状态指示**：图标下方 `4px` 圆点标识“运行中”（`normal | maximized | minimized`）；悬停显示胶囊 Tooltip（应用名）；支持轻量相邻图标缩放波浪（可在设置中关闭，遵循 `prefers-reduced-motion`）。
- **桌面图标交互**：
  - 预置 4 个图标：「文件」「备忘录」「系统设置」「欢迎指南.md」。
  - 单击选中（高亮背景与聚焦框），双击或选中后按 `Enter` 打开；点击桌面空白处取消选中并将焦点切回桌面。

### 3.5 键盘快捷键与无障碍（A11y）规范
- **Esc 分层消费规则**（防止误关窗口）：
  1. 若存在打开的顶部下拉菜单 / 右键菜单 / 确认弹层 → 优先关闭该浮层。
  2. 否则，若窗口内输入框处于搜索/重命名态 → 退出编辑/清空搜索。
  3. 否则，若存在当前焦点内部窗口（`activeWindowId !== null`）→ **关闭当前焦点窗口**。
- **全局与应用内快捷键**（Windows 优先使用 `Ctrl`，macOS 自动兼容 `Meta/Cmd`）：

| 快捷键 | 行为 | 说明 |
| :--- | :--- | :--- |
| `Esc` | 关闭当前浮层，无浮层时关闭当前焦点应用窗口 | 满足验收标准且防误触 |
| `Ctrl+W` | 关闭当前焦点内部应用窗口 | 不关闭外层宿主窗口 |
| `Ctrl+M` | 最小化当前焦点内部应用窗口 | 飞入 Dock |
| `Ctrl+Tab` / `Alt+\`` | 在已打开的可见内部窗口间循环切换焦点 | 避开 Windows 系统 `Alt+Tab` |
| `Ctrl+1` / `2` / `3` | 唤起或聚焦「文件」「备忘录」「系统设置」 | 键盘直达全部应用 |
| `Ctrl+,` | 打开/聚焦「系统设置」 | 桌面常用习惯 |
| `Ctrl+Shift+T` | 切换浅色/深色主题 | 即时生效并持久化 |
| `Ctrl+N` | 备忘录新建笔记 / 文件管理器新建文件夹 | 随焦点应用上下文生效 |
| `Arrow` + `Enter` | 桌面图标与顶部下拉菜单导航 | 完整键盘操作 |

- **语义与 ARIA**：
  - 所有图标按钮（红黄绿、Dock 项、主题开关、视图切换等）必须配置明确的 `aria-label`。
  - 内部窗口容器使用 `role="dialog"` / `aria-label={appTitle}`；顶部菜单栏使用 `role="menubar"` / `role="menu"` / `role="menuitem"`；Dock 使用 `role="toolbar" aria-label="程序坞"`。
  - 所有交互元素在键盘操作时显示清晰高对比度 `:focus-visible` 外框。

---

## 4. 组件拆分

### 4.1 React 组件树

```text
App
├── WallpaperLayer                     # 原创 SVG/CSS 主题联动壁纸层
├── MenuBar                            # 顶部 32px 菜单栏（兼宿主拖拽区）
│   ├── TrafficLights (host)           # 宿主窗口红黄绿按钮（位于最左侧）
│   ├── BrandMenuButton                # 原创棱镜图标 + 系统菜单
│   ├── ActiveAppMenus                 # 随 activeWindowId 动态切换的菜单组
│   │   └── MenuDropdown               # 键盘可导航下拉菜单
│   ├── MenuBarDragRegion              # -webkit-app-region: drag 弹性区
│   └── MenuBarStatusTray              # 主题切换按钮 + 快捷键按钮 + 本地时钟
├── DesktopWorkspace                   # 桌面安全工作区 (top: 32px, bottom: 74px)
│   ├── DesktopIconGrid                # 右上角桌面图标网格（单选/双击/键盘导航）
│   │   └── DesktopIconItem
│   └── WindowManagerLayer             # 多窗口渲染容器
│       └── DesktopWindow (memo)       # 通用窗口壳：8向缩放热区 + 标题栏 + 动画壳
│           ├── WindowTitleBar         # 拖拽手柄 + TrafficLights + 居中标题 + 应用工具槽
│           ├── WindowResizeHandles    # n/s/e/w/ne/nw/se/sw 8向缩放手柄
│           └── AppContentSwitch       # 按 appId 挂载对应内置应用
│               ├── FilesApp           # 侧边栏 + 面包屑/搜索栏 + 网格/列表区 + 预览栏
│               ├── NotesApp           # 笔记列表/搜索栏 + 编辑器 + 底部字数状态栏
│               └── SettingsApp        # 分类侧边栏 + 外观/桌面窗口/关于面板
├── Dock                               # 底部悬浮玻璃 Dock（图标/运行点/Tooltip/放大波浪）
│   ├── DockItem (files / notes / settings)
│   ├── DockDivider
│   └── DockUtilityItem (废纸篓 / 主题切换)
└── ShortcutHelpModal (按需渲染)       # 菜单「帮助 → 快捷键速览」轻量弹层
```

### 4.2 三个内置应用核心设计要点
1. **文件（`FilesApp`）**：
   - **虚拟文件系统结构**：扁平节点表 `Record<string, VfsNode>`（`id, parentId, name, kind: 'folder' | 'text' | 'image' | 'doc', content?, meta, updatedAt, trashed`），预置「文稿」「图片」「下载」「欢迎指南.md」「设计灵感.txt」「极光预览.svg」等丰富离线示例数据。
   - **跨应用联动**：双击虚拟文本文件（`.md`/`.txt`）时，若「备忘录」中不存在对应笔记则创建只读/可编辑副本并自动打开聚焦「备忘录」；点击预览栏可就地查看文本与内联 SVG 缩略图。
2. **备忘录（`NotesApp`）**：
   - 预置 2 篇离线示例笔记（《欢迎使用 AuraDesk》《快速上手清单》）。
   - 支持标题自动取首行、置顶分组、实时搜索过滤、新建/删除、字数与最后编辑时间展示。
   - 编辑防抖（`400ms`）写入 `notes.json`，关闭重开完整保留。
3. **系统设置与关于（`SettingsApp`）**：
   - **外观**：浅色/深色主题可视化预览卡片、3 套原创壁纸缩略图切换、4 种强调色圆点、毛玻璃与动效减弱开关。
   - **桌面与窗口**：Dock 悬停放大开关、启动时是否恢复上次打开的内部窗口、一键「整理/重置窗口默认位置」。
   - **关于**：原创几何徽标、AuraDesk 版本号、宿主运行时版本（通过 IPC 从主进程安全读取 `electron / chrome / node / platform`）、版权与非官方声明、重置全部本地数据按钮（带二次确认）。

---

## 5. 状态管理与持久化

### 5.1 选型：Zustand（分片 Store + 精确选择器）
- **选型理由**：相比 React Context（更新任一窗口属性易引发整个桌面树重渲染）和 Redux Toolkit（样板偏重），Zustand 仅 ~1KB、无 Provider 嵌套、天然支持基于 `selector` 的细粒度订阅，与 60fps 窗口拖拽/焦点切换目标高度契合。

### 5.2 Store 分片设计

```ts
// src/renderer/store/useDesktopStore.ts (核心状态结构示意)
export type AppId = 'files' | 'notes' | 'settings';
export type WindowMode = 'closed' | 'normal' | 'maximized' | 'minimized';
export type ThemeMode = 'light' | 'dark';
export type WallpaperId = 'aurora' | 'dune' | 'alpine';
export type AccentId = 'blue' | 'violet' | 'emerald' | 'amber';

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AppWindowState {
  id: AppId;
  mode: WindowMode;
  restoreMode: 'normal' | 'maximized';
  bounds: WindowBounds;
  minWidth: number;
  minHeight: number;
  hasOpenedBefore: boolean;
}

export interface PreferencesState {
  theme: ThemeMode;
  wallpaper: WallpaperId;
  accent: AccentId;
  dockMagnification: boolean;
  reduceMotion: boolean;
  restoreInnerWindowsOnLaunch: boolean;
}
```

拆分为 4 个清晰 Store（低耦合、独立防抖持久化）：
1. `useWindowStore`：管理 `windows: Record<AppId, AppWindowState>`、`windowOrder: AppId[]`、`activeWindowId: AppId | null`、`workspaceRect`、以及 `openApp / closeWindow / minimizeWindow / toggleMaximize / focusWindow / commitBounds / clampAllToWorkspace / tileWindows` 动作。
2. `usePreferencesStore`：管理主题、壁纸、强调色、动效与恢复偏好；变更 `theme` / `accent` 时同步更新 `document.documentElement.dataset.theme`。
3. `useNotesStore`：管理备忘录列表、当前选中笔记 ID、搜索词及 CRUD 操作。
4. `useVfsStore`：管理虚拟文件节点、当前目录、视图模式（网格/列表）、选中节点、预览栏开关及目录操作。

### 5.3 60fps 窗口拖拽伪代码策略

```ts
// WindowTitleBar / useWindowDrag 伪代码核心思路
function onPointerDown(e: React.PointerEvent) {
  if (e.button !== 0 || isInteractiveTarget(e.target)) return;
  focusWindow(windowId);
  e.currentTarget.setPointerCapture(e.pointerId);

  const startX = e.clientX;
  const startY = e.clientY;
  let rafId = 0;
  let pendingX = currentBounds.x;
  let pendingY = currentBounds.y;

  const onPointerMove = (ev: PointerEvent) => {
    const rawX = currentBounds.x + (ev.clientX - startX);
    const rawY = currentBounds.y + (ev.clientY - startY);
    ({ x: pendingX, y: pendingY } = clampPosition(rawX, rawY, currentBounds, workspaceRect));

    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        // 直接操作 GPU transform，拖拽期间零 React 重渲染
        windowElRef.current!.style.transform = `translate3d(${pendingX}px, ${pendingY}px, 0)`;
        rafId = 0;
      });
    }
  };

  const onPointerUp = () => {
    cancelAnimationFrame(rafId);
    commitBounds(windowId, { ...currentBounds, x: pendingX, y: pendingY }); // 一次性提交 + 防抖存盘
  };
}
```

### 5.4 本地 JSON 持久化策略（`app.getPath('userData')`）
在 `userData/auradesk-data/` 下拆分独立 JSON 文件，避免高频窗口拖拽重写全部笔记内容：
- `host-window.json`：外层 Electron 宿主窗口坐标、宽高、是否最大化（由主进程监听 `resize` / `move` / `maximize` / `unmaximize` 并 `300ms` 防抖写入，关闭前立即 flush）。
- `preferences.json`：深浅色主题、壁纸、强调色、Dock 与动效设置。
- `workspace.json`：3 个内部应用窗口的 `bounds`、`mode` 与 `windowOrder`。
- `notes.json`：备忘录数据。
- `vfs.json`：虚拟文件管理器用户变更数据。

**原子写入与容错**：
- 所有写入采用「先写入 `*.tmp` → `fs.promises.rename` 覆盖目标文件」原子替换，防止异常退出导致 JSON 截断损坏。
- 每个文件携带 `schemaVersion: 1`；若读取时 JSON 解析失败或结构校验不通过，自动将损坏文件重命名为 `*.corrupt.<ts>` 并回退安全默认值，保证应用永不白屏崩溃。
- **多显示器与分辨率变更容错**：启动恢复 `host-window.json` 时，主进程调用 `screen.getAllDisplays()` 校验保存的矩形与任意显示器的 `workArea` 是否有足够交集（如宽高至少重叠 `200×120px`）；若上次连接的外接屏已拔出导致坐标悬空，自动居中重置到主屏安全尺寸。

---

## 6. Electron 安全配置与 IPC 架构

### 6.1 `BrowserWindow` 安全基线（主进程）

```ts
// src/main/window.ts 关键安全配置示意
const mainWindow = new BrowserWindow({
  width: restored.width,
  height: restored.height,
  x: restored.x,
  y: restored.y,
  minWidth: 1024,
  minHeight: 640,
  frame: false,
  titleBarStyle: process.platform === 'darwin' ? 'hidden' : undefined,
  backgroundColor: initialTheme === 'dark' ? '#16191f' : '#eef2f7', // 防启动白屏闪烁
  show: false, // ready-to-show 后再显示
  webPreferences: {
    preload: path.join(__dirname, '../preload/index.mjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    devTools: !app.isPackaged, // 生产包默认禁用 DevTools（或仅环境变量显式开启）
  },
});
```

### 6.2 防御纵深措施
1. **导航与新窗口拦截**：
   - `mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))` 禁止打开任何未受控子窗口。
   - 监听 `will-navigate`，生产模式拦截一切非本地应用入口的跳转。
2. **严格 CSP（Content-Security-Policy）**：
   - 生产模式通过 `session.defaultSession.webRequest.onHeadersReceived` 注入（同时在 `index.html` 声明）：
     `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'self';`
   - 离线零外网请求：`connect-src 'none'` 在生产包彻底阻断任何意外网络外联。
3. **无敏感权限授予**：
   - `session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))` 拒绝摄像头、麦克风、地理位置、通知等无关权限。
4. **单实例锁**：
   - 使用 `app.requestSingleInstanceLock()`，重复启动时自动恢复并聚焦已有单窗口，而非多开窗口。
5. **IPC 输入校验**：
   - 主进程对每个 `ipcMain.handle` 通道编写严格的运行时白名单 Schema 校验器（校验字段类型、枚举值、最大 JSON 体积上限如 `2MB`、字符串长度上限），拒绝任何非法载荷，禁止渲染进程传入任意文件路径。

### 6.3 Preload 桥接与 IPC 接口契约

Preload 通过 `contextBridge.exposeInMainWorld('desktopApi', api)` 仅暴露最小必要 API，不直接暴露 `ipcRenderer`：

| IPC 通道 | 方向 | 参数 / 返回值 | 用途 |
| :--- | :--- | :--- | :--- |
| `host:minimize` | Renderer → Main (`invoke`) | `void` → `void` | 宿主窗口最小化 |
| `host:toggleMaximize` | Renderer → Main (`invoke`) | `void` → `{ isMaximized: boolean }` | 宿主窗口最大化/还原 |
| `host:close` | Renderer → Main (`invoke`) | `void` → `void` | 刷新持久化并关闭应用 |
| `host:getState` | Renderer → Main (`invoke`) | `void` → `{ isMaximized: boolean; platform: NodeJS.Platform }` | 初始化读取宿主状态 |
| `host:stateChanged` | Main → Renderer (`send`) | `{ isMaximized: boolean }` | 宿主状态变更推送（返回 `unsubscribe`） |
| `storage:loadBootstrap` | Renderer → Main (`invoke`) | `void` → `{ preferences, workspace, notes, vfs }` | 启动一次性水合全部本地状态 |
| `storage:savePreferences` | Renderer → Main (`invoke`) | `PreferencesPayload` → `{ ok: boolean }` | 保存主题与桌面偏好 |
| `storage:saveWorkspace` | Renderer → Main (`invoke`) | `WorkspacePayload` → `{ ok: boolean }` | 保存内部窗口状态与位置 |
| `storage:saveNotes` | Renderer → Main (`invoke`) | `NotesPayload` → `{ ok: boolean }` | 保存备忘录数据 |
| `storage:saveVfs` | Renderer → Main (`invoke`) | `VfsPayload` → `{ ok: boolean }` | 保存虚拟文件系统数据 |
| `storage:resetAll` | Renderer → Main (`invoke`) | `void` → `{ preferences, workspace, notes, vfs }` | 清空并重建默认本地数据 |
| `app:getSystemInfo` | Renderer → Main (`invoke`) | `void` → `{ appVersion, electron, chrome, node, platform }` | 供「设置 → 关于」展示 |

```ts
// src/shared/ipc.ts (Preload 暴露接口定义示意)
export interface DesktopApi {
  host: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<{ isMaximized: boolean }>;
    close: () => Promise<void>;
    getState: () => Promise<HostWindowState>;
    onStateChange: (cb: (state: HostWindowState) => void) => () => void;
  };
  storage: {
    loadBootstrap: () => Promise<BootstrapData>;
    savePreferences: (data: PreferencesState) => Promise<{ ok: boolean }>;
    saveWorkspace: (data: WorkspaceSnapshot) => Promise<{ ok: boolean }>;
    saveNotes: (data: NotesSnapshot) => Promise<{ ok: boolean }>;
    saveVfs: (data: VfsSnapshot) => Promise<{ ok: boolean }>;
    resetAll: () => Promise<BootstrapData>;
  };
  app: {
    getSystemInfo: () => Promise<SystemInfo>;
  };
}
```

---

## 7. 文件结构与打包方案

### 7.1 项目文件清单（实现第一版将创建的完整文件）

```text
macdesktop/
├── design.md                                 # 本设计文档
├── package.json                              # 依赖、dev/build/dist 脚本
├── tsconfig.json                             # TypeScript 根配置
├── tsconfig.node.json                        # 主进程与 Preload TS 配置
├── tsconfig.web.json                         # 渲染进程 React TS 配置
├── electron.vite.config.ts                   # electron-vite 三端构建配置
├── electron-builder.yml                      # Windows NSIS/Portable 打包配置（含 macOS 后续占位）
├── build/
│   ├── icon.svg                              # 原创 AuraDesk 应用主图标源矢量
│   └── icon.ico                              # Windows 安装包与任务栏多尺寸图标（由原创 SVG 生成）
└── src/
    ├── shared/                               # 主进程/Preload/渲染进程共享纯类型与默认值（无 Node 依赖）
    │   ├── types.ts                          # AppId、WindowBounds、Theme、Notes、Vfs 等领域类型
    │   ├── ipc.ts                            # IPC 通道常量与 DesktopApi 类型契约
    │   └── defaults.ts                       # 默认偏好、默认窗口尺寸、预置备忘录与虚拟文件种子数据
    ├── main/                                 # Electron 主进程
    │   ├── index.ts                          # 应用入口、单实例锁、CSP/权限拦截、生命周期管理
    │   ├── window.ts                         # BrowserWindow 创建、多屏边界校验、bounds 防抖持久化
    │   ├── storage.ts                        # userData JSON 原子读写、schema 校验与损坏兜底
    │   ├── validators.ts                     # IPC 入参白名单校验函数
    │   └── ipcHandlers.ts                    # 注册 host:* / storage:* / app:* IPC 处理器
    ├── preload/                              # Electron 安全桥接层（sandboxed）
    │   └── index.ts                          # contextBridge 暴露受限 window.desktopApi
    └── renderer/                             # React 渲染进程
        ├── index.html                        # SPA 入口 HTML（含安全 CSP meta）
        ├── main.tsx                          # React 挂载与启动前数据水合
        ├── env.d.ts                          # Window.desktopApi 与 CSS Modules 类型声明
        ├── App.tsx                           # 顶层桌面组合、全局快捷键绑定、窗口 resize 同步
        ├── styles/
        │   ├── tokens.css                    # 浅色/深色/强调色/阴影/层级 Design Tokens
        │   ├── reset.css                     # 轻量跨平台样式重置与焦点可见环
        │   └── wallpapers.css                # 3 套原创矢量渐变壁纸样式
        ├── store/
        │   ├── useWindowStore.ts             # 内部窗口状态机、焦点层级与边界 clamp
        │   ├── usePreferencesStore.ts        # 主题/壁纸/强调色/动效偏好与防抖持久化
        │   ├── useNotesStore.ts              # 备忘录状态与防抖持久化
        │   └── useVfsStore.ts                # 虚拟文件系统状态与防抖持久化
        ├── hooks/
        │   ├── useWindowDrag.ts              # Pointer Events + rAF 60fps 拖拽 Hook
        │   ├── useWindowResize.ts            # 8 方向缩放 Hook
        │   ├── useGlobalShortcuts.ts         # Esc 分层消费与全局快捷键调度
        │   └── useClock.ts                   # 离线本地时钟 Hook
        ├── icons/
        │   ├── BrandLogo.tsx                 # 原创棱镜系统徽标 SVG
        │   ├── AppIcons.tsx                  # 原创「文件」「备忘录」「系统设置」「废纸篓」Squircle SVG
        │   └── TrafficGlyphs.tsx             # 红黄绿按钮悬停极细符号 SVG
        └── components/
            ├── common/
            │   ├── TrafficLights.tsx         # 复用于宿主菜单栏与内部窗口的红黄绿组件
            │   └── TrafficLights.module.css
            ├── desktop/
            │   ├── WallpaperLayer.tsx
            │   ├── DesktopIconGrid.tsx       # 桌面图标网格与键盘导航
            │   ├── DesktopIconGrid.module.css
            │   ├── ShortcutHelpModal.tsx     # 快捷键速览浮层
            │   └── ShortcutHelpModal.module.css
            ├── menubar/
            │   ├── MenuBar.tsx               # 顶部 32px 菜单栏、动态应用菜单与宿主控制区
            │   ├── MenuBar.module.css
            │   ├── MenuDropdown.tsx          # 下拉菜单（支持鼠标滑过切换与键盘导航）
            │   └── menuConfig.ts             # 桌面与 3 个内置应用的动态菜单定义
            ├── dock/
            │   ├── Dock.tsx                  # 底部悬浮 Dock、放大曲线与最小化目标坐标注册
            │   └── Dock.module.css
            ├── window/
            │   ├── WindowManagerLayer.tsx    # 窗口层容器
            │   ├── DesktopWindow.tsx         # 内部窗口通用壳（标题栏/拖拽/缩放/最小化动画）
            │   └── DesktopWindow.module.css
            └── apps/
                ├── files/
                │   ├── FilesApp.tsx          # 虚拟文件管理器主组件
                │   ├── FilesPreviewPane.tsx  # 文本与 SVG 文件预览面板
                │   └── FilesApp.module.css
                ├── notes/
                │   ├── NotesApp.tsx          # 备忘录双栏应用
                │   └── NotesApp.module.css
                └── settings/
                    ├── SettingsApp.tsx       # 设置与关于主框架
                    ├── AppearancePane.tsx    # 主题/壁纸/强调色面板
                    ├── DesktopPane.tsx       # 桌面/Dock/窗口恢复设置面板
                    ├── AboutPane.tsx         # 原创声明、运行时信息与重置面板
                    └── SettingsApp.module.css
```

### 7.2 构建与打包方案
- **核心工具链**：
  - `electron-vite`：一次构建生成 `out/main/index.js`、`out/preload/index.mjs`、`out/renderer/*`，开发期支持渲染进程毫秒级 HMR 与主进程自动重启。
  - `electron-builder`：负责 Windows 安装包与便携包产出，并预留 macOS 配置。
- **NPM 脚本规划**：
  - `npm run dev`：启动开发模式单窗口应用（`electron-vite dev`）。
  - `npm run typecheck`：分别校验主进程/Preload 与渲染进程 TypeScript 类型。
  - `npm run build`：执行类型检查 + 生产构建（`npm run typecheck && electron-vite build`）。
  - `npm run package:win`：生成 Windows 未打包目录版（`electron-builder --win --dir`），便于快速冒烟验证。
  - `npm run dist:win`：生成 Windows NSIS 安装包（`AuraDesk-Setup-<version>.exe`，支持自定义安装路径、创建桌面快捷方式）与便携版（`AuraDesk-Portable-<version>.exe`）。
  - `npm run dist:mac`（后续项）：在 `electron-builder.yml` 中预留 `mac.target: ['dmg']`、`category` 等配置，暂不在 Windows 环境下强行打包。

---

## 8. 验收测试矩阵

实现完成后将逐项执行以下可量化验证：

| 类别 | 验收项 | 验证方式与通过标准 |
| :--- | :--- | :--- |
| **启动与宿主控制** | 开发模式单窗口启动 | `npm run dev` 启动无报错、无白屏闪烁；单实例锁生效；顶部菜单栏空白区可拖拽整个应用窗口，双击空白区切换最大化，宿主红黄绿按钮可正常关闭/最小化/最大化 |
| **3 个内置应用** | 打开/关闭/最小化/恢复 | 桌面图标、Dock、菜单栏均可打开「文件」「备忘录」「系统设置」；应用核心功能（虚拟目录浏览/新建/预览、备忘录新建/编辑/搜索、设置切换）全部离线可用 |
| **窗口管理** | 拖拽/8向缩放/焦点/层级 | 任意窗口可流畅拖拽与 8 方向缩放并受最小尺寸与工作区边界限制；点击后置窗口立即置顶且视觉阴影/红黄绿态切换；最小化飞入 Dock，再点 Dock 原状态恢复 |
| **动态菜单栏** | 菜单随焦点应用变化 | 分别聚焦桌面、文件、备忘录、设置时，菜单栏标题与下拉菜单项正确切换且所有菜单命令真实生效 |
| **主题与持久化** | 深浅色切换与重启恢复 | 切换深浅色主题、调整宿主窗口尺寸/位置、编辑备忘录后彻底关闭应用再重开，宿主窗口位置/大小、主题及备忘录内容完整恢复；拔掉副屏或写入越界坐标时自动回正 |
| **多分辨率适配** | `1440×900` 与 `1280×720` | 将宿主窗口分别固定为 `1440×900` 和 `1280×720`，依次打开全部 3 个应用并排列，验证菜单栏、桌面图标、窗口内容、Dock 均无溢出、遮挡或明显错位 |
| **性能（60fps）** | 拖拽/缩放/动画帧率 | 在 Windows 下借助 Chromium Performance/FPS Meter 实测拖拽窗口、缩放窗口、最小化/恢复动画帧率稳定接近 60fps，无长帧卡顿 |
| **无障碍与键盘** | 键盘全链路与 ARIA | 全程仅用键盘完成：打开应用（`Ctrl+1/2/3`）、切换焦点（`Ctrl+Tab`）、最小化（`Ctrl+M`）、`Esc` 优先关菜单再关焦点窗口；检查全部按钮均含 `aria-label` 与 `:focus-visible` 焦点环 |
| **安全与合规** | 安全配置与素材审计 | 确认 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、生产 CSP 生效；全局检查代码与资源目录无 Apple Logo、SF Symbols、原版壁纸或硬编码密钥 |
| **构建与打包** | `npm run build` & 安装包 | `npm run build` 和 `npm run dist:win` 零错误通过；生成的 Windows 打包产物可在脱离开发服务器的情况下离线独立启动并运行全部功能 |

---

## 9. 风险与不做什么

### 9.1 关键工程风险与缓解措施
1. **Windows 上高频 `backdrop-filter` 拖拽掉帧**：
   - *缓解*：仅对静态小面积玻璃区域（菜单栏、Dock、标题栏/侧边栏）启用适度模糊（`18px`）；拖拽态采用 `transform: translate3d` + `rAF` 避开 React 重渲染；提供「减弱透明与动效」设置项兜底低配核显设备。
2. **Windows DPI 缩放（125%/150%）导致重启后窗口位置漂移或尺寸微缩**：
   - *缓解*：主进程使用 `getNormalBounds()`（非最大化状态 bounds）持久化逻辑像素，并在恢复前结合 `screen.getDisplayMatching` 与 `workArea` 做安全裁剪。
3. **Electron 无边框窗口在 Windows 下拖拽区遮挡点击事件**：
   - *缓解*：严格隔离 `-webkit-app-region: drag` 仅作用于菜单栏纯空白区，所有按钮、菜单下拉触点、系统状态区显式声明 `-webkit-app-region: no-drag`，并避免把下拉弹层置于 drag 区域内。
4. **JSON 本地持久化并发写入损坏**：
   - *缓解*：按域分文件 + 渲染端 `300ms–400ms` 防抖 + 主进程串行队列原子写入（`.tmp` → `rename`）+ 退出前 `before-quit` 刷新 + 损坏自动备份回退。

### 9.2 明确不做什么（Out of Scope）
- **不做**真实本机磁盘/文件系统读写、系统命令执行或内置终端（Terminal）。
- **不做**多用户账户系统、锁屏登录鉴权、权限管理系统或真实多进程操作系统内核模拟。
- **不做**浏览器、日历、邮件、应用商店等超出 3 个内置应用之外的额外应用。
- **不做**云同步、在线登录、遥测上报或任何依赖外部网络的在线功能。
- **不做**重型 UI 组件库（如 MUI、Ant Design、Chakra UI）的引入。
- **不做**第一版即完成 macOS 签名公证（Notarization）与 `.dmg` 正式发布（仅预留 `electron-builder` macOS 配置与跨平台兼容代码，Windows 安装包为第一版交付重点）。

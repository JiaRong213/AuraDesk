# AuraDesk — Liquid Glass Desktop Beautification Suite

AuraDesk 是一款面向 **Windows 10 / 11**（兼容 macOS）的原创浅色/深色液态玻璃桌面美化套件，基于 **Electron + React + TypeScript + Vite + Win32 原生桥接 (`koffi`)** 构建。100% 离线运行，不修改用户系统壁纸，不收集任何数据。

## 核心特性

- **原生级顶部菜单栏 (`28px`)**
  - 支持「浅白/深色液态玻璃」与「全透明无底框」双模式，支持自定义左上角 SVG/PNG 图标。
  - **顶栏防遮挡**：通过 Windows 原生 `SHAppBarMessage` 预留顶部工作区，最大化窗口（WPS、浏览器、资源管理器等）不会再被顶栏遮挡标签页与缩放/关闭按钮；中段空白区支持鼠标穿透拖动，也支持顶栏自动隐藏。
  - **右上角运行应用托盘**：实时展示运行中与后台常驻软件小图标，点击可切到前台、关闭窗口、彻底退出或隐藏图标，支持在控制台按应用自定义筛选。
- **双引擎液态玻璃 Dock 程序坞**
  - **超清透水滴晶透** & **模糊玻璃（磨砂亚克力）** 双样式自由切换，基于 WebGL2 实时光学折射与零闪烁定帧渲染引擎，鼠标左右扫过时图标丝滑放大且背景稳如静水。
  - 60fps 连续波浪放大、128px 高清图标提取与智能苹果风超椭圆底板、支持自定义任意应用图标。
  - 中间分区仿 macOS 最近活跃未固定应用槽位；**右侧分割线右边区域支持自由添加、删除、排序与左右互移应用**，右侧内置入口（桌面收纳栏、文件夹栈、Windows 系统设置、AuraDesk 控制台、废纸篓）均可独立显隐。
- **常驻桌面小组件栏**
  - 贴合桌面底层（不遮挡正常窗口，支持切换左侧/右侧停靠或置顶悬浮），与底部 Dock 共享同一套 WebGL2 实时液态玻璃引擎，自动同步玻璃样式、透明度与折射强度。
  - 内置 **时钟小组件**（经典指针表盘 + 大号数字一键切换）与 **桌面 App 收纳栏**（自动扫描桌面快捷方式与文件、实时搜索、右键固定到 Dock 左右区）。
- **液态玻璃控制中心与后台任务管理**
  - 集成 Windows 真实音频控制（主音量/静音、麦克风音量/静音、扬声器与麦克风默认设备热切换）、笔记本屏幕亮度调节、多屏投影、区域截图与快捷设置。
  - 独立「后台任务管理」面板与侧边小组件中心，可一键唤起或安全退出托盘常驻应用。
- **安全与系统集成**
  - 严格启用 `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`。
  - **全屏 / 无边框游戏零偏移保护 + 游戏模式 (`Ctrl+Alt+G`)**：自动检测独占全屏与无边框全屏游戏，即时释放顶部工作区并自动校准偏移的无边框游戏窗口；支持通过快捷键、顶栏视图菜单、系统托盘或控制台一键切换游戏模式。
  - 隐藏 Windows 原生任务栏与 AppBar 工作区均在退出或异常终止时自动安全恢复；开机自启动完整兼容便携版（Portable）与安装版（Setup）真实可执行路径。

## 下载与使用

前往本仓库的 [Releases](https://github.com/JiaRong213/AuraDesk/releases) 页面下载最新 Windows 构建产物：
- `AuraDesk-Setup-3.0.0.exe` — Windows 标准安装版
- `AuraDesk-Portable-3.0.0.exe` — 免安装绿色便携版

## 本地开发与打包

环境要求：Node.js 20+（推荐 22+）、Windows 10/11。

```bash
# 安装依赖
npm install

# 开发模式启动
npm run dev

# 类型检查与构建
npm run typecheck
npm run build

# 打包 Windows 安装版与便携版（输出至 release/）
npm run dist:win
```

## 项目结构

```text
src/
├── main/          # Electron 主进程、Win32 FFI 桥接、音频/亮度/自启动控制、覆盖层窗口管理
├── preload/       # 安全 contextBridge 有限 IPC 暴露
├── renderer/      # React 19 渲染进程（顶栏、Dock + WebGL2 液态玻璃、桌面小组件栏、控制中心、控制台）
└── shared/        # 共享类型、默认配置与 IPC 通道定义
```

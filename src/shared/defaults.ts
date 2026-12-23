import type { BeautifierConfig, SystemTelemetry, WallpaperSample } from './types';

export const TOPBAR_HEIGHT = 28;
export const TOPBAR_DROPDOWN_HEIGHT = 380;
export const WIN11_DWM_TOP_BLEED_PAD = 40;
export const DOCK_CANVAS_HEIGHT = 280;
export const CONTROL_CENTER_WIDTH = 356;
export const CONTROL_CENTER_HEIGHT = 548;
export const WIDGETS_DRAWER_WIDTH = 344;
export const FOLDER_STACK_WIDTH = 404;
export const FOLDER_STACK_HEIGHT = 344;
export const DESKTOP_DRAWER_WIDTH = 468;
export const DESKTOP_DRAWER_HEIGHT = 442;
export const BACKGROUND_TASKS_WIDTH = 376;
export const BACKGROUND_TASKS_HEIGHT = 476;
export const DESKTOP_WIDGETS_WIDTH = 248;

export function createDefaultConfig(): BeautifierConfig {
  return {
    theme: 'light',
    accent: 'blue',
    glassOpacity: 0.62,
    reduceMotion: false,
    showTopBar: true,
    topbarReserveSpace: true,
    topbarAutoHide: false,
    topbarTransparent: false,
    topbarTextMode: 'auto',
    topbarCustomIconDataUrl: null,
    showBatteryPercent: false,
    topbarTrayEnabled: true,
    topbarTrayFilterMode: 'all-except-hidden',
    topbarTrayHiddenApps: [],
    topbarTraySelectedApps: [],
    topbarTrayMaxIcons: 8,
    showDock: true,
    dockSize: 'medium',
    dockIconStyle: 'glass-plate',
    dockGlassStyle: 'crystal-drop',
    dockLiquidRefraction: 0.75,
    dockScreenshotCompat: false,
    dockMagnification: true,
    dockShowUnpinnedRunning: true,
    dockRecentLimit: 3,
    dockAutoHide: false,
    dockFolderPath: '',
    showStartMenuInDock: true,
    showDesktopDrawerInDock: true,
    showFolderStackInDock: true,
    showWinSettingsInDock: true,
    showConsoleInDock: true,
    showTrashInDock: true,
    customDockIcons: {},
    hideWindowsTaskbar: false,
    autoHideInFullscreen: true,
    gameMode: false,
    launchAtLogin: false,
    stickyNoteText: [
      '今日灵感与待办',
      '- [ ] 点击顶栏右上角双滑块打开液态玻璃控制中心',
      '- [ ] 点击顶栏右上角时间可随时滑出小组件侧边栏',
      '- [ ] 点击 Dock 右侧文件夹快速预览下载目录文件',
    ].join('\n'),
    pinnedApps: [],
    dockRightPinnedApps: [],
    showWidgetBar: true,
    widgetBarPosition: 'left',
    widgetBarAlwaysOnTop: false,
    widgetBarShowClock: true,
    widgetBarClockStyle: 'analog',
    widgetBarShowAppShelf: true,
  };
}

export function createInitialTelemetry(): SystemTelemetry {
  return {
    cpuPercent: 0,
    memPercent: 0,
    memUsedGb: 0,
    memTotalGb: 0,
    batteryPercent: null,
    batteryCharging: false,
    uptimeMinutes: 0,
    activeAppName: '桌面',
    activeWindowTitle: '',
    activeHwnd: null,
    network: {
      connected: true,
      kind: 'wifi',
      name: '已连接',
    },
    volume: {
      level: 50,
      muted: false,
      available: false,
    },
  };
}

export function createInitialWallpaperSample(): WallpaperSample {
  return {
    topbarLuminance: 'light',
    topbarBackdropDataUrl: null,
    dockBackdropDataUrl: null,
  };
}

export type OverlayRole =
  | 'topbar'
  | 'dock'
  | 'desktopwidgets'
  | 'controlcenter'
  | 'widgetsdrawer'
  | 'folderstack'
  | 'desktopdrawer'
  | 'backgroundtasks'
  | 'settings';

export type ThemeMode = 'light' | 'dark';

export type AccentId = 'blue' | 'violet' | 'emerald' | 'amber';

export type DockSize = 'small' | 'medium' | 'large';

export type DockIconStyle = 'glass-plate' | 'floating';

export type DockGlassStyle = 'crystal-drop' | 'frosted-blur';

export type DockIconShape = 'full-squircle' | 'shaped';

export type DockRecentLimit = 3 | 5 | 0;

export type DockSection = 'left' | 'recent' | 'right';

export type TopbarTextMode = 'auto' | 'light' | 'dark';

export type TopbarTrayFilterMode = 'all-except-hidden' | 'only-selected';

export type WidgetBarPosition = 'left' | 'right';

export type WidgetBarClockStyle = 'analog' | 'digital';

export type WindowSnapMode = 'left' | 'right' | 'center' | 'maximize' | 'minimize';

export type MediaAction = 'prev' | 'playPause' | 'next';

export interface PinnedApp {
  id: string;
  name: string;
  exePath: string;
  args?: string;
}

export interface RunningWindowInfo {
  hwnd: string;
  pid: number;
  title: string;
  appName: string;
  exePath: string;
  isMinimized: boolean;
  isForeground: boolean;
}

export interface DockItemView {
  key: string;
  name: string;
  exePath: string;
  args?: string;
  pinned: boolean;
  section: DockSection;
  pinnedId?: string;
  runningWindows: RunningWindowInfo[];
  isForeground: boolean;
  iconDataUrl: string;
  iconShape?: DockIconShape;
  hasCustomIcon?: boolean;
}

export interface NetworkStatus {
  connected: boolean;
  kind: 'wifi' | 'ethernet' | 'offline';
  name: string;
}

export interface VolumeStatus {
  level: number; // 0..100
  muted: boolean;
  available: boolean;
}

export interface AudioEndpointDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface ControlHubState {
  volume: VolumeStatus;
  mic: VolumeStatus;
  brightness: {
    level: number; // 0..100
    available: boolean;
  };
  outputs: AudioEndpointDevice[];
  inputs: AudioEndpointDevice[];
}

export type WinSettingsPage =
  | 'home'
  | 'network'
  | 'bluetooth'
  | 'sound'
  | 'mixer'
  | 'display'
  | 'nightlight'
  | 'power'
  | 'accessibility';

export type WinQuickAction = 'quickSettings' | 'project' | 'screenshot';

export interface SystemTelemetry {
  cpuPercent: number;
  memPercent: number;
  memUsedGb: number;
  memTotalGb: number;
  batteryPercent: number | null;
  batteryCharging: boolean;
  uptimeMinutes: number;
  activeAppName: string;
  activeWindowTitle: string;
  activeHwnd: string | null;
  network: NetworkStatus;
  volume: VolumeStatus;
}

export interface WallpaperSample {
  topbarLuminance: 'light' | 'dark';
  topbarBackdropDataUrl: string | null;
  dockBackdropDataUrl: string | null;
}

export interface FolderStackItem {
  name: string;
  fullPath: string;
  isDirectory: boolean;
  sizeLabel: string;
  modifiedAt: number;
  iconDataUrl: string;
}

export interface FolderStackView {
  folderPath: string;
  folderName: string;
  items: FolderStackItem[];
}

export interface DesktopDrawerItem {
  name: string;
  fullPath: string;
  targetPath: string;
  targetArgs?: string;
  kind: 'shortcut' | 'file' | 'folder';
  extLabel: string;
  source: 'user' | 'public';
  iconDataUrl: string;
}

export interface DesktopDrawerView {
  userDesktopPath: string;
  publicDesktopPath: string;
  shortcuts: DesktopDrawerItem[];
  files: DesktopDrawerItem[];
}

export interface DockGlassFrame {
  width: number;
  height: number;
  capX: number; // Screen DIP X of captured texture left edge
  capY: number; // Screen DIP Y of captured texture top edge
  capW: number; // Screen DIP width of captured texture
  capH: number; // Screen DIP height of captured texture
  rgba: Uint8Array;
}

export interface DockGlassBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BeautifierConfig {
  theme: ThemeMode;
  accent: AccentId;
  glassOpacity: number;
  reduceMotion: boolean;
  showTopBar: boolean;
  topbarReserveSpace: boolean; // Win32 SHAppBarMessage work-area reservation so maximized windows never overlap TopBar
  topbarAutoHide: boolean; // Auto-hide TopBar off top edge until hovered
  topbarTransparent: boolean;
  topbarTextMode: TopbarTextMode;
  topbarCustomIconDataUrl: string | null;
  showBatteryPercent: boolean;
  topbarTrayEnabled: boolean;
  topbarTrayFilterMode: TopbarTrayFilterMode;
  topbarTrayHiddenApps: string[];
  topbarTraySelectedApps: string[];
  topbarTrayMaxIcons: number;
  showDock: boolean;
  dockSize: DockSize;
  dockIconStyle: DockIconStyle;
  dockGlassStyle: DockGlassStyle;
  dockLiquidRefraction: number; // 0..1 optical edge bending & dispersion intensity
  dockScreenshotCompat: boolean; // false = WebGL2 live real-time refraction; true = screenshot/OBS compatible fallback
  dockMagnification: boolean;
  dockShowUnpinnedRunning: boolean;
  dockRecentLimit: DockRecentLimit;
  dockAutoHide: boolean;
  dockFolderPath: string; // empty string => Windows Downloads folder
  showStartMenuInDock: boolean;
  showDesktopDrawerInDock: boolean;
  showFolderStackInDock: boolean;
  showWinSettingsInDock: boolean;
  showConsoleInDock: boolean;
  showTrashInDock: boolean;
  customDockIcons: Record<string, string>;
  hideWindowsTaskbar: boolean;
  autoHideInFullscreen: boolean;
  gameMode: boolean; // Temporarily releases TopBar AppBar & hides overlays for 100% native game alignment
  launchAtLogin: boolean;
  stickyNoteText: string;
  pinnedApps: PinnedApp[];
  dockRightPinnedApps: PinnedApp[];
  showWidgetBar: boolean;
  widgetBarPosition: WidgetBarPosition;
  widgetBarAlwaysOnTop: boolean;
  widgetBarShowClock: boolean;
  widgetBarClockStyle: WidgetBarClockStyle;
  widgetBarShowAppShelf: boolean;
}

export interface AutoLaunchStatus {
  enabled: boolean;
  effectivePath: string;
  isPortable: boolean;
  isPackaged: boolean;
  pathExists: boolean;
  registryValue: string | null;
  disabledBySystem: boolean;
  healthy: boolean;
  message: string;
}

export interface BackgroundTaskItem {
  key: string;
  name: string;
  exePath: string;
  pids: number[];
  processCount: number;
  memoryMb: number;
  hasVisibleWindow: boolean;
  primaryHwnd: string | null;
  windowTitle: string;
  iconDataUrl: string;
  iconShape?: DockIconShape;
}

export interface SystemInfo {
  appName: string;
  appVersion: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
  userDataPath: string;
  win32Available: boolean;
}

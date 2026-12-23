import type {
  AutoLaunchStatus,
  BackgroundTaskItem,
  BeautifierConfig,
  ControlHubState,
  DesktopDrawerView,
  DockGlassBounds,
  DockGlassFrame,
  DockItemView,
  FolderStackView,
  MediaAction,
  OverlayRole,
  PinnedApp,
  SystemInfo,
  SystemTelemetry,
  VolumeStatus,
  WallpaperSample,
  WinQuickAction,
  WinSettingsPage,
  WindowSnapMode,
} from './types';

export const IPC_CHANNELS = {
  // Config
  CONFIG_GET: 'config:get',
  CONFIG_UPDATE: 'config:update',
  CONFIG_RESET: 'config:reset',
  CONFIG_CHANGED: 'config:changed',
  CONFIG_PICK_BRAND_ICON: 'config:pickBrandIcon',
  CONFIG_PICK_STACK_FOLDER: 'config:pickStackFolder',

  // Dock & Real Windows Apps
  DOCK_GET_ITEMS: 'dock:getItems',
  DOCK_ITEMS_CHANGED: 'dock:itemsChanged',
  DOCK_ACTIVATE_ITEM: 'dock:activateItem',
  DOCK_LAUNCH_NEW: 'dock:launchNew',
  DOCK_MINIMIZE_HWND: 'dock:minimizeHwnd',
  DOCK_CLOSE_HWND: 'dock:closeHwnd',
  DOCK_PIN_APP: 'dock:pinApp',
  DOCK_UNPIN_APP: 'dock:unpinApp',
  DOCK_REORDER_PINNED: 'dock:reorderPinned',
  DOCK_PICK_APP_DIALOG: 'dock:pickAppDialog',
  DOCK_PIN_RIGHT_APP: 'dock:pinRightApp',
  DOCK_UNPIN_RIGHT_APP: 'dock:unpinRightApp',
  DOCK_REORDER_RIGHT_PINNED: 'dock:reorderRightPinned',
  DOCK_PICK_RIGHT_APP_DIALOG: 'dock:pickRightAppDialog',
  DOCK_MOVE_PINNED_SECTION: 'dock:movePinnedSection',
  DOCK_PICK_CUSTOM_ICON: 'dock:pickCustomIcon',
  DOCK_RESET_CUSTOM_ICON: 'dock:resetCustomIcon',
  DOCK_OPEN_RECYCLE_BIN: 'dock:openRecycleBin',
  DOCK_REPORT_GLASS_BOUNDS: 'dock:reportGlassBounds',
  DOCK_GLASS_FRAME: 'dock:glassFrame',
  WIDGETS_REPORT_GLASS_BOUNDS: 'widgets:reportGlassBounds',
  WIDGETS_GLASS_FRAME: 'widgets:glassFrame',

  // Folder Stack
  STACK_GET_VIEW: 'stack:getView',
  STACK_OPEN_ITEM: 'stack:openItem',
  STACK_OPEN_FOLDER: 'stack:openFolder',

  // Desktop Shortcut Organizer Drawer
  DRAWER_GET_VIEW: 'drawer:getView',
  DRAWER_OPEN_ITEM: 'drawer:openItem',
  DRAWER_REVEAL_ITEM: 'drawer:revealItem',
  DRAWER_OPEN_DESKTOP_FOLDER: 'drawer:openDesktopFolder',

  // System Telemetry, Audio, Network, Window Actions & Read-only Wallpaper Sample
  SYSTEM_GET_TELEMETRY: 'system:getTelemetry',
  SYSTEM_TELEMETRY_CHANGED: 'system:telemetryChanged',
  SYSTEM_GET_WALLPAPER_SAMPLE: 'system:getWallpaperSample',
  SYSTEM_WALLPAPER_SAMPLE_CHANGED: 'system:wallpaperSampleChanged',
  SYSTEM_SET_VOLUME: 'system:setVolume',
  SYSTEM_TOGGLE_MUTE: 'system:toggleMute',
  SYSTEM_GET_CONTROL_HUB: 'system:getControlHub',
  SYSTEM_SET_MIC_VOLUME: 'system:setMicVolume',
  SYSTEM_TOGGLE_MIC_MUTE: 'system:toggleMicMute',
  SYSTEM_SET_AUDIO_OUTPUT: 'system:setAudioOutput',
  SYSTEM_SET_AUDIO_INPUT: 'system:setAudioInput',
  SYSTEM_SET_BRIGHTNESS: 'system:setBrightness',
  SYSTEM_RUN_QUICK_ACTION: 'system:runQuickAction',
  SYSTEM_SEND_MEDIA_KEY: 'system:sendMediaKey',
  SYSTEM_SNAP_ACTIVE: 'system:snapActive',
  SYSTEM_SHOW_DESKTOP: 'system:showDesktop',
  SYSTEM_TOGGLE_START_MENU: 'system:toggleStartMenu',
  SYSTEM_TOGGLE_SEARCH: 'system:toggleSearch',
  SYSTEM_LOCK_SCREEN: 'system:lockScreen',
  SYSTEM_OPEN_TASK_MANAGER: 'system:openTaskManager',
  SYSTEM_OPEN_WIN_SETTINGS: 'system:openWinSettings',
  SYSTEM_LIST_BG_TASKS: 'system:listBgTasks',
  SYSTEM_BG_TASKS_CHANGED: 'system:bgTasksChanged',
  SYSTEM_QUIT_BG_TASK: 'system:quitBgTask',
  SYSTEM_FOCUS_BG_TASK: 'system:focusBgTask',
  SYSTEM_LAUNCH_PATH: 'system:launchPath',

  // Overlay Controls
  OVERLAY_SET_IGNORE_MOUSE: 'overlay:setIgnoreMouse',
  OVERLAY_OPEN_SETTINGS: 'overlay:openSettings',
  OVERLAY_CLOSE_SELF: 'overlay:closeSelf',
  OVERLAY_MINIMIZE_SELF: 'overlay:minimizeSelf',
  OVERLAY_TOGGLE_CONTROL_CENTER: 'overlay:toggleControlCenter',
  OVERLAY_TOGGLE_WIDGETS_DRAWER: 'overlay:toggleWidgetsDrawer',
  OVERLAY_TOGGLE_FOLDER_STACK: 'overlay:toggleFolderStack',
  OVERLAY_TOGGLE_DESKTOP_DRAWER: 'overlay:toggleDesktopDrawer',
  OVERLAY_TOGGLE_BG_TASKS: 'overlay:toggleBgTasks',
  OVERLAY_EXPAND_TOPBAR: 'overlay:expandTopbar',

  // App Lifecycle
  APP_GET_INFO: 'app:getInfo',
  APP_GET_AUTO_LAUNCH_STATUS: 'app:getAutoLaunchStatus',
  APP_REPAIR_AUTO_LAUNCH: 'app:repairAutoLaunch',
  APP_QUIT: 'app:quit',
} as const;

export interface AuraDesktopApi {
  role: OverlayRole;
  config: {
    get: () => Promise<BeautifierConfig>;
    update: (patch: Partial<BeautifierConfig>) => Promise<BeautifierConfig>;
    reset: () => Promise<BeautifierConfig>;
    onChange: (cb: (cfg: BeautifierConfig) => void) => () => void;
    pickBrandIcon: () => Promise<BeautifierConfig | null>;
    pickStackFolder: () => Promise<BeautifierConfig | null>;
  };
  dock: {
    getItems: () => Promise<DockItemView[]>;
    onItemsChange: (cb: (items: DockItemView[]) => void) => () => void;
    activateItem: (key: string) => Promise<void>;
    launchNew: (exePath: string, args?: string) => Promise<void>;
    minimizeHwnd: (hwnd: string) => Promise<void>;
    closeHwnd: (hwnd: string) => Promise<void>;
    pinApp: (app: Omit<PinnedApp, 'id'>) => Promise<BeautifierConfig>;
    unpinApp: (idOrExe: string) => Promise<BeautifierConfig>;
    reorderPinned: (ids: string[]) => Promise<BeautifierConfig>;
    pickAppDialog: () => Promise<BeautifierConfig | null>;
    pinRightApp: (app: Omit<PinnedApp, 'id'>) => Promise<BeautifierConfig>;
    unpinRightApp: (idOrExe: string) => Promise<BeautifierConfig>;
    reorderRightPinned: (ids: string[]) => Promise<BeautifierConfig>;
    pickRightAppDialog: () => Promise<BeautifierConfig | null>;
    movePinnedSection: (idOrExe: string, targetSection: 'left' | 'right') => Promise<BeautifierConfig>;
    pickCustomIcon: (appKey: string) => Promise<BeautifierConfig | null>;
    resetCustomIcon: (appKey: string) => Promise<BeautifierConfig>;
    openRecycleBin: () => Promise<void>;
    reportGlassBounds: (bounds: DockGlassBounds) => void;
    onGlassFrame: (cb: (frame: DockGlassFrame) => void) => () => void;
  };
  widgets: {
    reportGlassBounds: (bounds: DockGlassBounds) => void;
    onGlassFrame: (cb: (frame: DockGlassFrame) => void) => () => void;
  };
  stack: {
    getView: () => Promise<FolderStackView>;
    openItem: (fullPath: string) => Promise<void>;
    openFolder: () => Promise<void>;
  };
  drawer: {
    getView: () => Promise<DesktopDrawerView>;
    openItem: (fullPath: string) => Promise<void>;
    revealItem: (fullPath: string) => Promise<void>;
    openDesktopFolder: () => Promise<void>;
  };
  system: {
    getTelemetry: () => Promise<SystemTelemetry>;
    onTelemetryChange: (cb: (data: SystemTelemetry) => void) => () => void;
    getWallpaperSample: () => Promise<WallpaperSample>;
    onWallpaperSampleChange: (cb: (sample: WallpaperSample) => void) => () => void;
    setVolume: (level: number) => Promise<VolumeStatus>;
    toggleMute: () => Promise<VolumeStatus>;
    getControlHub: () => Promise<ControlHubState>;
    setMicVolume: (level: number) => Promise<ControlHubState>;
    toggleMicMute: () => Promise<ControlHubState>;
    setAudioOutput: (deviceId: string) => Promise<ControlHubState>;
    setAudioInput: (deviceId: string) => Promise<ControlHubState>;
    setBrightness: (level: number) => Promise<ControlHubState>;
    runQuickAction: (action: WinQuickAction) => Promise<void>;
    sendMediaKey: (action: MediaAction) => Promise<void>;
    snapActive: (mode: WindowSnapMode) => Promise<void>;
    showDesktop: () => Promise<void>;
    toggleStartMenu: () => Promise<void>;
    toggleSystemSearch: () => Promise<void>;
    lockScreen: () => Promise<void>;
    openTaskManager: () => Promise<void>;
    openWinSettings: (page: WinSettingsPage) => Promise<void>;
    listBackgroundTasks: () => Promise<BackgroundTaskItem[]>;
    onBackgroundTasksChange: (cb: (tasks: BackgroundTaskItem[]) => void) => () => void;
    quitBackgroundTask: (
      exePath: string,
      force?: boolean
    ) => Promise<{ ok: boolean; tasks: BackgroundTaskItem[] }>;
    focusBackgroundTask: (exePath: string) => Promise<boolean>;
    launchPath: (targetPath: string, args?: string) => Promise<void>;
  };
  overlay: {
    setIgnoreMouse: (ignore: boolean) => void;
    openSettings: (section?: string) => Promise<void>;
    closeSelf: () => Promise<void>;
    minimizeSelf: () => Promise<void>;
    toggleControlCenter: () => Promise<void>;
    toggleWidgetsDrawer: () => Promise<void>;
    toggleFolderStack: (anchorScreenX?: number) => Promise<void>;
    toggleDesktopDrawer: (anchorScreenX?: number) => Promise<void>;
    toggleBackgroundTasks: (anchorScreenX?: number) => Promise<void>;
    expandTopbar: (expanded: boolean) => void;
  };
  app: {
    getInfo: () => Promise<SystemInfo>;
    getAutoLaunchStatus: () => Promise<AutoLaunchStatus>;
    repairAutoLaunch: () => Promise<AutoLaunchStatus>;
    quit: () => Promise<void>;
  };
}

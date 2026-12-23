import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type AuraDesktopApi } from '../shared/ipc';
import type {
  BackgroundTaskItem,
  BeautifierConfig,
  DockGlassBounds,
  DockGlassFrame,
  DockItemView,
  MediaAction,
  OverlayRole,
  PinnedApp,
  SystemTelemetry,
  WallpaperSample,
  WinQuickAction,
  WinSettingsPage,
  WindowSnapMode,
} from '../shared/types';

function resolveOverlayRole(): OverlayRole {
  try {
    const loc = (globalThis as { location?: { search?: string } }).location;
    const params = new URLSearchParams(loc?.search ?? '');
    const r = params.get('role');
    if (
      r === 'topbar' ||
      r === 'dock' ||
      r === 'desktopwidgets' ||
      r === 'controlcenter' ||
      r === 'widgetsdrawer' ||
      r === 'folderstack' ||
      r === 'desktopdrawer' ||
      r === 'backgroundtasks' ||
      r === 'settings'
    ) {
      return r;
    }
  } catch {
    // fallback
  }
  return 'settings';
}

const desktopApi: AuraDesktopApi = Object.freeze({
  role: resolveOverlayRole(),
  config: Object.freeze({
    get: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET),
    update: (patch: Partial<BeautifierConfig>) =>
      ipcRenderer.invoke(IPC_CHANNELS.CONFIG_UPDATE, patch),
    reset: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_RESET),
    onChange: (cb: (cfg: BeautifierConfig) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, cfg: BeautifierConfig) => cb(cfg);
      ipcRenderer.on(IPC_CHANNELS.CONFIG_CHANGED, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.CONFIG_CHANGED, listener);
    },
    pickBrandIcon: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_PICK_BRAND_ICON),
    pickStackFolder: () => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_PICK_STACK_FOLDER),
  }),
  dock: Object.freeze({
    getItems: () => ipcRenderer.invoke(IPC_CHANNELS.DOCK_GET_ITEMS),
    onItemsChange: (cb: (items: DockItemView[]) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, items: DockItemView[]) => cb(items);
      ipcRenderer.on(IPC_CHANNELS.DOCK_ITEMS_CHANGED, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.DOCK_ITEMS_CHANGED, listener);
    },
    activateItem: (key: string) => ipcRenderer.invoke(IPC_CHANNELS.DOCK_ACTIVATE_ITEM, key),
    launchNew: (exePath: string, args?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_LAUNCH_NEW, exePath, args),
    minimizeHwnd: (hwnd: string) => ipcRenderer.invoke(IPC_CHANNELS.DOCK_MINIMIZE_HWND, hwnd),
    closeHwnd: (hwnd: string) => ipcRenderer.invoke(IPC_CHANNELS.DOCK_CLOSE_HWND, hwnd),
    pinApp: (app: Omit<PinnedApp, 'id'>) => ipcRenderer.invoke(IPC_CHANNELS.DOCK_PIN_APP, app),
    unpinApp: (idOrExe: string) => ipcRenderer.invoke(IPC_CHANNELS.DOCK_UNPIN_APP, idOrExe),
    reorderPinned: (ids: string[]) => ipcRenderer.invoke(IPC_CHANNELS.DOCK_REORDER_PINNED, ids),
    pickAppDialog: () => ipcRenderer.invoke(IPC_CHANNELS.DOCK_PICK_APP_DIALOG),
    pinRightApp: (app: Omit<PinnedApp, 'id'>) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_PIN_RIGHT_APP, app),
    unpinRightApp: (idOrExe: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_UNPIN_RIGHT_APP, idOrExe),
    reorderRightPinned: (ids: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_REORDER_RIGHT_PINNED, ids),
    pickRightAppDialog: () => ipcRenderer.invoke(IPC_CHANNELS.DOCK_PICK_RIGHT_APP_DIALOG),
    movePinnedSection: (idOrExe: string, targetSection: 'left' | 'right') =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_MOVE_PINNED_SECTION, idOrExe, targetSection),
    pickCustomIcon: (appKey: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_PICK_CUSTOM_ICON, appKey),
    resetCustomIcon: (appKey: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCK_RESET_CUSTOM_ICON, appKey),
    openRecycleBin: () => ipcRenderer.invoke(IPC_CHANNELS.DOCK_OPEN_RECYCLE_BIN),
    reportGlassBounds: (bounds: DockGlassBounds) =>
      ipcRenderer.send(IPC_CHANNELS.DOCK_REPORT_GLASS_BOUNDS, bounds),
    onGlassFrame: (cb: (frame: DockGlassFrame) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, frame: DockGlassFrame) => cb(frame);
      ipcRenderer.on(IPC_CHANNELS.DOCK_GLASS_FRAME, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.DOCK_GLASS_FRAME, listener);
    },
  }),
  widgets: Object.freeze({
    reportGlassBounds: (bounds: DockGlassBounds) =>
      ipcRenderer.send(IPC_CHANNELS.WIDGETS_REPORT_GLASS_BOUNDS, bounds),
    onGlassFrame: (cb: (frame: DockGlassFrame) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, frame: DockGlassFrame) => cb(frame);
      ipcRenderer.on(IPC_CHANNELS.WIDGETS_GLASS_FRAME, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.WIDGETS_GLASS_FRAME, listener);
    },
  }),
  stack: Object.freeze({
    getView: () => ipcRenderer.invoke(IPC_CHANNELS.STACK_GET_VIEW),
    openItem: (fullPath: string) => ipcRenderer.invoke(IPC_CHANNELS.STACK_OPEN_ITEM, fullPath),
    openFolder: () => ipcRenderer.invoke(IPC_CHANNELS.STACK_OPEN_FOLDER),
  }),
  drawer: Object.freeze({
    getView: () => ipcRenderer.invoke(IPC_CHANNELS.DRAWER_GET_VIEW),
    openItem: (fullPath: string) => ipcRenderer.invoke(IPC_CHANNELS.DRAWER_OPEN_ITEM, fullPath),
    revealItem: (fullPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.DRAWER_REVEAL_ITEM, fullPath),
    openDesktopFolder: () => ipcRenderer.invoke(IPC_CHANNELS.DRAWER_OPEN_DESKTOP_FOLDER),
  }),
  system: Object.freeze({
    getTelemetry: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_TELEMETRY),
    onTelemetryChange: (cb: (data: SystemTelemetry) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: SystemTelemetry) => cb(data);
      ipcRenderer.on(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, listener);
    },
    getWallpaperSample: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_WALLPAPER_SAMPLE),
    onWallpaperSampleChange: (cb: (sample: WallpaperSample) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, sample: WallpaperSample) => cb(sample);
      ipcRenderer.on(IPC_CHANNELS.SYSTEM_WALLPAPER_SAMPLE_CHANGED, listener);
      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.SYSTEM_WALLPAPER_SAMPLE_CHANGED, listener);
    },
    setVolume: (level: number) => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_VOLUME, level),
    toggleMute: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_TOGGLE_MUTE),
    getControlHub: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_CONTROL_HUB),
    setMicVolume: (level: number) => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_MIC_VOLUME, level),
    toggleMicMute: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_TOGGLE_MIC_MUTE),
    setAudioOutput: (deviceId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_AUDIO_OUTPUT, deviceId),
    setAudioInput: (deviceId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_AUDIO_INPUT, deviceId),
    setBrightness: (level: number) => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_BRIGHTNESS, level),
    runQuickAction: (action: WinQuickAction) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_RUN_QUICK_ACTION, action),
    sendMediaKey: (action: MediaAction) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SEND_MEDIA_KEY, action),
    snapActive: (mode: WindowSnapMode) => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SNAP_ACTIVE, mode),
    showDesktop: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SHOW_DESKTOP),
    toggleStartMenu: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_TOGGLE_START_MENU),
    toggleSystemSearch: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_TOGGLE_SEARCH),
    lockScreen: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_LOCK_SCREEN),
    openTaskManager: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_OPEN_TASK_MANAGER),
    openWinSettings: (page: WinSettingsPage) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_OPEN_WIN_SETTINGS, page),
    listBackgroundTasks: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_LIST_BG_TASKS),
    onBackgroundTasksChange: (cb: (tasks: BackgroundTaskItem[]) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, tasks: BackgroundTaskItem[]) => cb(tasks);
      ipcRenderer.on(IPC_CHANNELS.SYSTEM_BG_TASKS_CHANGED, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.SYSTEM_BG_TASKS_CHANGED, listener);
    },
    quitBackgroundTask: (exePath: string, force?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_QUIT_BG_TASK, exePath, force),
    focusBackgroundTask: (exePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_FOCUS_BG_TASK, exePath),
    launchPath: (targetPath: string, args?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_LAUNCH_PATH, targetPath, args),
  }),
  overlay: Object.freeze({
    setIgnoreMouse: (ignore: boolean) =>
      ipcRenderer.send(IPC_CHANNELS.OVERLAY_SET_IGNORE_MOUSE, ignore),
    openSettings: (section?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_OPEN_SETTINGS, section),
    closeSelf: () => ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_CLOSE_SELF),
    minimizeSelf: () => ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_MINIMIZE_SELF),
    toggleControlCenter: () => ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_TOGGLE_CONTROL_CENTER),
    toggleWidgetsDrawer: () => ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_TOGGLE_WIDGETS_DRAWER),
    toggleFolderStack: (anchorScreenX?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_TOGGLE_FOLDER_STACK, anchorScreenX),
    toggleDesktopDrawer: (anchorScreenX?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_TOGGLE_DESKTOP_DRAWER, anchorScreenX),
    toggleBackgroundTasks: (anchorScreenX?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.OVERLAY_TOGGLE_BG_TASKS, anchorScreenX),
    expandTopbar: (expanded: boolean) =>
      ipcRenderer.send(IPC_CHANNELS.OVERLAY_EXPAND_TOPBAR, expanded),
  }),
  app: Object.freeze({
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO),
    getAutoLaunchStatus: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_AUTO_LAUNCH_STATUS),
    repairAutoLaunch: () => ipcRenderer.invoke(IPC_CHANNELS.APP_REPAIR_AUTO_LAUNCH),
    quit: () => ipcRenderer.invoke(IPC_CHANNELS.APP_QUIT),
  }),
});

contextBridge.exposeInMainWorld('desktopApi', desktopApi);

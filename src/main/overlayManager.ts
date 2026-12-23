import { BrowserWindow, Menu, Tray, app, nativeImage, screen } from 'electron';
import path from 'node:path';
import {
  BACKGROUND_TASKS_HEIGHT,
  BACKGROUND_TASKS_WIDTH,
  CONTROL_CENTER_HEIGHT,
  CONTROL_CENTER_WIDTH,
  DESKTOP_DRAWER_HEIGHT,
  DESKTOP_DRAWER_WIDTH,
  DESKTOP_WIDGETS_WIDTH,
  DOCK_CANVAS_HEIGHT,
  FOLDER_STACK_HEIGHT,
  FOLDER_STACK_WIDTH,
  TOPBAR_DROPDOWN_HEIGHT,
  TOPBAR_HEIGHT,
  WIDGETS_DRAWER_WIDTH,
  WIN11_DWM_TOP_BLEED_PAD,
} from '../shared/defaults';
import { IPC_CHANNELS } from '../shared/ipc';
import type {
  BackgroundTaskItem,
  BeautifierConfig,
  DockGlassBounds,
  DockItemView,
  OverlayRole,
  SystemTelemetry,
  WallpaperSample,
} from '../shared/types';
import { buildDockItems, listBackgroundTasks, normalizeExeKey } from './appsService';
import type { StorageService } from './storage';
import { NetworkService, VolumeService, syncAutoLaunch } from './systemControls';
import { TelemetryService } from './telemetryService';
import { WallpaperSamplerService } from './wallpaperSampler';
import { win32 } from './win32';

export class OverlayManager {
  private readonly windows = new Map<OverlayRole, BrowserWindow>();
  readonly network = new NetworkService();
  readonly volume = new VolumeService();
  private readonly telemetry: TelemetryService;
  private readonly wallpaperSampler = new WallpaperSamplerService();

  private tray: Tray | null = null;
  private appBarWin: BrowserWindow | null = null;
  private dockPollTimer: NodeJS.Timeout | null = null;
  private bgTasksPollTimer: NodeJS.Timeout | null = null;
  private telemetryTimer: NodeJS.Timeout | null = null;
  private fullscreenTimer: NodeJS.Timeout | null = null;
  private wallpaperTimer: NodeJS.Timeout | null = null;
  private glassCaptureTimer: NodeJS.Timeout | null = null;
  private widgetsGlassCaptureTimer: NodeJS.Timeout | null = null;

  private dockGlassBounds: DockGlassBounds | null = null;
  private dockCaptureExcluded = false;
  private lastGlassFingerprint = -1;
  private glassUnchangedCount = 0;

  private widgetsGlassBounds: DockGlassBounds | null = null;
  private widgetsCaptureExcluded = false;
  private lastWidgetsGlassFingerprint = -1;
  private widgetsGlassUnchangedCount = 0;

  private latestDockItems: DockItemView[] = [];
  private latestDockSig = '';
  private latestBgTasks: BackgroundTaskItem[] = [];
  private latestBgTasksSig = '';
  private recentUnpinnedSlots: string[] = [];
  private recentLastActive = new Map<string, number>();
  private latestTelemetry: SystemTelemetry;
  private latestWallpaperSample: WallpaperSample;

  private isQuitting = false;
  private topbarExpanded = false;
  private hiddenForFullscreen = false;

  constructor(private readonly storage: StorageService) {
    this.telemetry = new TelemetryService(this.network, this.volume);
    this.latestTelemetry = this.telemetry.collect();
    this.latestWallpaperSample = this.wallpaperSampler.sample();
  }

  async init(): Promise<void> {
    let config = this.storage.loadConfig();
    // Always start fresh out of Game Mode on app launch so overlays are never unexpectedly invisible after reboot
    if (config.gameMode) {
      config = this.storage.updateConfig({ gameMode: false });
    }

    this.volume.start();
    this.network.refresh();
    this.latestWallpaperSample = this.wallpaperSampler.sample();

    this.createTray();
    this.applySystemSettings(config);

    if (config.showTopBar) this.ensureOverlay('topbar');
    if (config.showDock) this.ensureOverlay('dock');
    if (this.shouldShowWidgetBar(config)) this.ensureOverlay('desktopwidgets');

    this.startPolling();
    this.bindDisplayEvents();

    await Promise.all([this.refreshDockItems(true), this.refreshBackgroundTasks(true)]);
  }

  private shouldShowWidgetBar(config: BeautifierConfig): boolean {
    return Boolean(
      config.showWidgetBar && (config.widgetBarShowClock || config.widgetBarShowAppShelf)
    );
  }

  private ensureAppBarAnchorWindow(): BrowserWindow {
    if (this.appBarWin && !this.appBarWin.isDestroyed()) {
      return this.appBarWin;
    }
    const win = new BrowserWindow({
      x: -32000,
      y: -32000,
      width: 1,
      height: 1,
      frame: false,
      transparent: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      movable: false,
      show: false,
      title: '',
    });
    this.appBarWin = win;
    return win;
  }

  private syncTopAppBar(config: BeautifierConfig): void {
    if (process.platform !== 'win32' || !win32.isAvailable()) return;
    const shouldReserve =
      !this.isQuitting &&
      !this.hiddenForFullscreen &&
      !config.gameMode &&
      config.showTopBar &&
      config.topbarReserveSpace &&
      !config.topbarAutoHide;

    if (!shouldReserve) {
      win32.removeTopAppBar();
      return;
    }

    const primary = screen.getPrimaryDisplay();
    const { bounds } = primary;
    const anchor = this.ensureAppBarAnchorWindow();
    const phys = screen.dipToScreenRect(anchor, {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: TOPBAR_HEIGHT,
    });
    win32.setTopAppBar(anchor.getNativeWindowHandle(), {
      left: phys.x,
      top: phys.y,
      right: phys.x + phys.width,
      bottom: phys.y + phys.height,
    });
  }

  getAppIcon(): Electron.NativeImage {
    const iconPath = path.join(app.getAppPath(), 'build', 'icon.png');
    return nativeImage.createFromPath(iconPath);
  }

  private getRendererUrl(
    role: OverlayRole,
    extraQuery?: string
  ): { url?: string; file?: string; search: string } {
    const search = `?role=${role}${extraQuery ? `&${extraQuery}` : ''}`;
    const devUrl = process.env.ELECTRON_RENDERER_URL;
    if (!app.isPackaged && devUrl) {
      return { url: `${devUrl}${search}`, search };
    }
    return {
      file: path.join(__dirname, '../renderer/index.html'),
      search,
    };
  }

  private loadRole(win: BrowserWindow, role: OverlayRole, extraQuery?: string): void {
    const target = this.getRendererUrl(role, extraQuery);
    if (target.url) {
      void win.loadURL(target.url);
    } else if (target.file) {
      void win.loadFile(target.file, { search: target.search });
    }
  }

  private createBaseWebPreferences(): Electron.WebPreferences {
    return {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged || process.env.AURADESK_DEVTOOLS === '1',
    };
  }

  private secureWebContents(win: BrowserWindow): void {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, targetUrl) => {
      const devUrl = process.env.ELECTRON_RENDERER_URL;
      if (devUrl && targetUrl.startsWith(devUrl)) return;
      event.preventDefault();
    });
  }

  private applyAcrylicToWindow(role: OverlayRole, win: BrowserWindow, config: BeautifierConfig): void {
    if (win.isDestroyed()) return;
    if (config.reduceMotion) {
      win32.setWindowAcrylic(win.getNativeWindowHandle(), false, config.theme, false);
      return;
    }

    if (role === 'topbar') {
      // TopBar uses optical wallpaper blur + liquid glass tint for razor-sharp ClearType-free text on Windows 11
      return;
    }

    if (
      role === 'controlcenter' ||
      role === 'widgetsdrawer' ||
      role === 'folderstack' ||
      role === 'desktopdrawer' ||
      role === 'backgroundtasks'
    ) {
      win32.setWindowAcrylic(win.getNativeWindowHandle(), true, config.theme, true);
    }
  }

  /**
   * Windows 11 24H2/26H2 DWM occasionally paints a phantom ~28px white non-client strip at
   * HWND y=0..28 on transparent click-through (WS_EX_LAYERED) overlays. Shifting topbar & dock
   * up by 40px when no display sits above the primary monitor places HWND y=0..40 completely
   * off-screen above the top bezel, making the white strip physically impossible to see.
   */
  private getSafeTopBleedPad(primary: Electron.Display): number {
    if (process.platform !== 'win32') return 0;
    const all = screen.getAllDisplays();
    const hasDisplayAbove = all.some(
      (d) =>
        d.id !== primary.id &&
        d.bounds.y + d.bounds.height <= primary.bounds.y + 4 &&
        d.bounds.x < primary.bounds.x + primary.bounds.width &&
        d.bounds.x + d.bounds.width > primary.bounds.x
    );
    return hasDisplayAbove ? 0 : WIN11_DWM_TOP_BLEED_PAD;
  }

  private getEffectiveBottomEdge(
    primary: Electron.Display,
    config: BeautifierConfig
  ): number {
    const { bounds, workArea } = primary;
    const screenBottom = bounds.y + bounds.height;
    if (config.hideWindowsTaskbar) {
      return screenBottom;
    }

    let bottomEdge = workArea.y + workArea.height;
    const tb = win32.getTaskbarPhysicalBounds();
    if (tb && tb.visible) {
      const dip = screen.screenToDipRect(null, {
        x: tb.left,
        y: tb.top,
        width: Math.max(0, tb.right - tb.left),
        height: Math.max(0, tb.bottom - tb.top),
      });
      const isHorizontalBottomBar =
        dip.width >= bounds.width * 0.5 &&
        dip.height >= 24 &&
        dip.height <= 140 &&
        dip.y >= bounds.y + bounds.height * 0.55;

      if (isHorizontalBottomBar) {
        // Handle both pinned taskbar (dip.y = screenBottom - dip.height) and auto-hide taskbar
        // tucked at the bottom edge (dip.y ≈ screenBottom - 2) that slides up on mouse approach
        const reservedTop =
          dip.y < screenBottom - 10 ? dip.y : screenBottom - dip.height;
        bottomEdge = Math.min(bottomEdge, reservedTop);
      }
    }

    return bottomEdge;
  }

  private setBoundsIfChanged(win: BrowserWindow, target: Electron.Rectangle): void {
    if (win.isDestroyed()) return;
    const cur = win.getBounds();
    if (
      cur.x === target.x &&
      cur.y === target.y &&
      cur.width === target.width &&
      cur.height === target.height
    ) {
      return;
    }
    win.setBounds(target);
  }

  ensureOverlay(role: OverlayRole, extraQuery?: string): BrowserWindow {
    const existing = this.windows.get(role);
    if (existing && !existing.isDestroyed()) {
      if (
        role === 'settings' ||
        role === 'controlcenter' ||
        role === 'widgetsdrawer' ||
        role === 'folderstack' ||
        role === 'desktopdrawer' ||
        role === 'backgroundtasks'
      ) {
        if (extraQuery) {
          this.loadRole(existing, role, extraQuery);
        }
        existing.show();
        existing.focus();
      }
      return existing;
    }

    const primary = screen.getPrimaryDisplay();
    const { bounds, workArea } = primary;
    const padTop = this.getSafeTopBleedPad(primary);
    const config = this.storage.loadConfig();
    const icon = this.getAppIcon();
    let win: BrowserWindow;
    let roleQuery = extraQuery;

    if (role === 'topbar') {
      if (padTop > 0) {
        roleQuery = roleQuery ? `${roleQuery}&padTop=${padTop}` : `padTop=${padTop}`;
      }
      win = new BrowserWindow({
        x: bounds.x,
        y: bounds.y - padTop,
        width: bounds.width,
        height: padTop + TOPBAR_HEIGHT,
        minHeight: TOPBAR_HEIGHT,
        type: 'toolbar',
        frame: false,
        transparent: true,
        thickFrame: false,
        roundedCorners: false,
        backgroundMaterial: 'none',
        backgroundColor: '#00000000',
        opacity: 0.996,
        focusable: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
      win.setIgnoreMouseEvents(true, { forward: true });
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          this.applyAcrylicToWindow('topbar', win, this.storage.loadConfig());
          if (!this.hiddenForFullscreen) win.showInactive();
        }
      });
    } else if (role === 'dock') {
      const dockWidth = Math.min(bounds.width, 1440);
      const dockX = Math.round(bounds.x + (bounds.width - dockWidth) / 2);
      const bottomEdge = this.getEffectiveBottomEdge(primary, config);
      const dockY = padTop > 0 ? bounds.y - padTop : bottomEdge - DOCK_CANVAS_HEIGHT;
      const dockH = Math.max(DOCK_CANVAS_HEIGHT, bottomEdge - dockY);

      win = new BrowserWindow({
        x: dockX,
        y: dockY,
        width: dockWidth,
        height: dockH,
        type: 'toolbar',
        frame: false,
        transparent: true,
        thickFrame: false,
        roundedCorners: false,
        backgroundMaterial: 'none',
        backgroundColor: '#00000000',
        opacity: 0.996,
        focusable: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      // Keep Dock below TopBar & Popovers ('screen-saver') while floating above normal desktop apps
      win.setAlwaysOnTop(true, 'pop-up-menu');
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
      win.setIgnoreMouseEvents(true, { forward: true });
      win.once('ready-to-show', () => {
        if (!win.isDestroyed() && !this.hiddenForFullscreen) {
          win.showInactive();
          this.syncDockGlassCapture();
        }
      });
    } else if (role === 'desktopwidgets') {
      if (padTop > 0) {
        roleQuery = roleQuery ? `${roleQuery}&padTop=${padTop}` : `padTop=${padTop}`;
      }
      const bottomEdge = this.getEffectiveBottomEdge(primary, config);
      const widgetX =
        config.widgetBarPosition === 'right'
          ? Math.round(bounds.x + bounds.width - DESKTOP_WIDGETS_WIDTH - 14)
          : Math.round(bounds.x + 14);
      const widgetY = bounds.y - padTop;
      const widgetH = Math.max(360, bottomEdge - widgetY - 92);

      win = new BrowserWindow({
        x: widgetX,
        y: widgetY,
        width: DESKTOP_WIDGETS_WIDTH,
        height: widgetH,
        type: 'toolbar',
        frame: false,
        transparent: true,
        thickFrame: false,
        roundedCorners: false,
        backgroundMaterial: 'none',
        backgroundColor: '#00000000',
        opacity: 0.996,
        focusable: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: config.widgetBarAlwaysOnTop,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      if (config.widgetBarAlwaysOnTop) {
        win.setAlwaysOnTop(true, 'floating');
      }
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
      win.setIgnoreMouseEvents(true, { forward: true });
      win.once('ready-to-show', () => {
        if (!win.isDestroyed() && !this.hiddenForFullscreen) {
          win.showInactive();
          const curCfg = this.storage.loadConfig();
          if (!curCfg.widgetBarAlwaysOnTop) {
            win32.sendWindowToBottom(win.getNativeWindowHandle());
          }
          this.syncWidgetsGlassCapture();
        }
      });
      win.on('blur', () => {
        const curCfg = this.storage.loadConfig();
        if (!win.isDestroyed() && !curCfg.widgetBarAlwaysOnTop) {
          win32.sendWindowToBottom(win.getNativeWindowHandle());
        }
      });
    } else if (role === 'controlcenter') {
      const x = Math.round(bounds.x + bounds.width - CONTROL_CENTER_WIDTH - 10);
      const y = bounds.y + TOPBAR_HEIGHT + 6;
      win = new BrowserWindow({
        x,
        y,
        width: CONTROL_CENTER_WIDTH,
        height: CONTROL_CENTER_HEIGHT,
        frame: false,
        transparent: true,
        thickFrame: false,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          this.applyAcrylicToWindow('controlcenter', win, this.storage.loadConfig());
          win.show();
          win.focus();
        }
      });
      win.on('blur', () => {
        if (!win.isDestroyed() && win.isVisible()) win.hide();
      });
    } else if (role === 'widgetsdrawer') {
      const topY = bounds.y + TOPBAR_HEIGHT + 8;
      const effectiveBottom = this.getEffectiveBottomEdge(primary, config);
      const maxH = Math.max(460, effectiveBottom - topY - 12);
      const drawerH = Math.min(720, maxH);
      const x = Math.round(bounds.x + bounds.width - WIDGETS_DRAWER_WIDTH - 10);

      win = new BrowserWindow({
        x,
        y: topY,
        width: WIDGETS_DRAWER_WIDTH,
        height: drawerH,
        frame: false,
        transparent: true,
        thickFrame: false,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          this.applyAcrylicToWindow('widgetsdrawer', win, this.storage.loadConfig());
          win.show();
          win.focus();
        }
      });
      win.on('blur', () => {
        if (!win.isDestroyed() && win.isVisible()) win.hide();
      });
    } else if (role === 'folderstack') {
      const bottomEdge = this.getEffectiveBottomEdge(primary, config);
      const x = Math.round(bounds.x + bounds.width / 2 + 60);
      const y = Math.max(bounds.y + TOPBAR_HEIGHT + 10, bottomEdge - 86 - FOLDER_STACK_HEIGHT);

      win = new BrowserWindow({
        x: Math.min(bounds.x + bounds.width - FOLDER_STACK_WIDTH - 14, x),
        y,
        width: FOLDER_STACK_WIDTH,
        height: FOLDER_STACK_HEIGHT,
        frame: false,
        transparent: true,
        thickFrame: false,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          this.applyAcrylicToWindow('folderstack', win, this.storage.loadConfig());
          win.show();
          win.focus();
        }
      });
      win.on('blur', () => {
        if (!win.isDestroyed() && win.isVisible()) win.hide();
      });
    } else if (role === 'desktopdrawer') {
      const bottomEdge = this.getEffectiveBottomEdge(primary, config);
      const x = Math.round(bounds.x + bounds.width / 2 + 20);
      const y = Math.max(bounds.y + TOPBAR_HEIGHT + 10, bottomEdge - 92 - DESKTOP_DRAWER_HEIGHT);

      win = new BrowserWindow({
        x: Math.min(bounds.x + bounds.width - DESKTOP_DRAWER_WIDTH - 14, x),
        y,
        width: DESKTOP_DRAWER_WIDTH,
        height: DESKTOP_DRAWER_HEIGHT,
        frame: false,
        transparent: true,
        thickFrame: false,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          this.applyAcrylicToWindow('desktopdrawer', win, this.storage.loadConfig());
          win.show();
          win.focus();
        }
      });
      win.on('blur', () => {
        if (!win.isDestroyed() && win.isVisible()) win.hide();
      });
    } else if (role === 'backgroundtasks') {
      const x = Math.round(bounds.x + bounds.width - BACKGROUND_TASKS_WIDTH - 96);
      const y = bounds.y + TOPBAR_HEIGHT + 6;
      win = new BrowserWindow({
        x: Math.max(bounds.x + 12, x),
        y,
        width: BACKGROUND_TASKS_WIDTH,
        height: BACKGROUND_TASKS_HEIGHT,
        frame: false,
        transparent: true,
        thickFrame: false,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        title: '',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          this.applyAcrylicToWindow('backgroundtasks', win, this.storage.loadConfig());
          win.show();
          win.focus();
        }
      });
      win.on('blur', () => {
        if (!win.isDestroyed() && win.isVisible()) win.hide();
      });
    } else {
      const width = Math.min(880, workArea.width - 80);
      const height = Math.min(620, workArea.height - 80);
      win = new BrowserWindow({
        width,
        height,
        minWidth: 720,
        minHeight: 500,
        frame: false,
        transparent: false,
        backgroundColor: config.theme === 'dark' ? '#191d26' : '#f4f7fc',
        icon: icon.isEmpty() ? undefined : icon,
        show: false,
        center: true,
        title: 'AuraDesk 控制台',
        webPreferences: this.createBaseWebPreferences(),
      });
      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          win.show();
          win.focus();
        }
      });
    }

    this.secureWebContents(win);
    this.windows.set(role, win);

    win.on('closed', () => {
      this.windows.delete(role);
      if (role === 'dock') {
        this.stopDockGlassCapture();
      } else if (role === 'desktopwidgets') {
        this.stopWidgetsGlassCapture();
      }
    });

    this.loadRole(win, role, roleQuery);
    return win;
  }

  closeOverlay(role: OverlayRole): void {
    const win = this.windows.get(role);
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    this.windows.delete(role);
  }

  private hidePopovers(except?: OverlayRole): void {
    for (const role of [
      'controlcenter',
      'widgetsdrawer',
      'folderstack',
      'desktopdrawer',
      'backgroundtasks',
    ] as const) {
      if (role === except) continue;
      const w = this.windows.get(role);
      if (w && !w.isDestroyed() && w.isVisible()) {
        w.hide();
      }
    }
  }

  openSettings(section?: string): void {
    this.hidePopovers();
    const query = section ? `section=${encodeURIComponent(section)}` : undefined;
    this.ensureOverlay('settings', query);
  }

  toggleBackgroundTasks(anchorScreenX?: number): void {
    this.hidePopovers('backgroundtasks');
    const primary = screen.getPrimaryDisplay();
    const { bounds } = primary;
    const rawX =
      typeof anchorScreenX === 'number' && Number.isFinite(anchorScreenX)
        ? Math.round(anchorScreenX - BACKGROUND_TASKS_WIDTH / 2)
        : Math.round(bounds.x + bounds.width - BACKGROUND_TASKS_WIDTH - 96);
    const clampedX = Math.max(
      bounds.x + 12,
      Math.min(bounds.x + bounds.width - BACKGROUND_TASKS_WIDTH - 12, rawX)
    );
    const targetY = bounds.y + TOPBAR_HEIGHT + 6;

    const existing = this.windows.get('backgroundtasks');
    if (existing && !existing.isDestroyed()) {
      if (existing.isVisible()) {
        existing.hide();
      } else {
        existing.setPosition(clampedX, targetY);
        existing.show();
        existing.focus();
      }
      return;
    }
    const win = this.ensureOverlay('backgroundtasks');
    win.setPosition(clampedX, targetY);
  }

  toggleControlCenter(): void {
    this.hidePopovers('controlcenter');
    void this.volume.refresh().then(() => {
      this.latestTelemetry = this.telemetry.collect();
      this.broadcast(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, this.latestTelemetry);
    });
    const existing = this.windows.get('controlcenter');
    if (existing && !existing.isDestroyed()) {
      if (existing.isVisible()) {
        existing.hide();
      } else {
        const primary = screen.getPrimaryDisplay();
        existing.setPosition(
          Math.round(primary.bounds.x + primary.bounds.width - CONTROL_CENTER_WIDTH - 10),
          primary.bounds.y + TOPBAR_HEIGHT + 6
        );
        existing.show();
        existing.focus();
      }
      return;
    }
    this.ensureOverlay('controlcenter');
  }

  toggleWidgetsDrawer(): void {
    this.hidePopovers('widgetsdrawer');
    const existing = this.windows.get('widgetsdrawer');
    if (existing && !existing.isDestroyed()) {
      if (existing.isVisible()) {
        existing.hide();
      } else {
        const primary = screen.getPrimaryDisplay();
        existing.setPosition(
          Math.round(primary.bounds.x + primary.bounds.width - WIDGETS_DRAWER_WIDTH - 10),
          primary.bounds.y + TOPBAR_HEIGHT + 8
        );
        existing.show();
        existing.focus();
      }
      return;
    }
    this.ensureOverlay('widgetsdrawer');
  }

  toggleFolderStack(anchorScreenX?: number): void {
    this.hidePopovers('folderstack');
    const primary = screen.getPrimaryDisplay();
    const { bounds } = primary;
    const config = this.storage.loadConfig();
    const bottomEdge = this.getEffectiveBottomEdge(primary, config);

    const targetX =
      typeof anchorScreenX === 'number' && Number.isFinite(anchorScreenX)
        ? Math.round(anchorScreenX - FOLDER_STACK_WIDTH / 2)
        : Math.round(bounds.x + bounds.width / 2 + 40);
    const clampedX = Math.max(
      bounds.x + 14,
      Math.min(bounds.x + bounds.width - FOLDER_STACK_WIDTH - 14, targetX)
    );
    const targetY = Math.max(bounds.y + TOPBAR_HEIGHT + 10, bottomEdge - 86 - FOLDER_STACK_HEIGHT);

    const existing = this.windows.get('folderstack');
    if (existing && !existing.isDestroyed()) {
      if (existing.isVisible()) {
        existing.hide();
      } else {
        existing.setPosition(clampedX, targetY);
        existing.show();
        existing.focus();
      }
      return;
    }
    const win = this.ensureOverlay('folderstack');
    win.setPosition(clampedX, targetY);
  }

  toggleDesktopDrawer(anchorScreenX?: number): void {
    this.hidePopovers('desktopdrawer');
    const primary = screen.getPrimaryDisplay();
    const { bounds } = primary;
    const config = this.storage.loadConfig();
    const bottomEdge = this.getEffectiveBottomEdge(primary, config);

    const targetX =
      typeof anchorScreenX === 'number' && Number.isFinite(anchorScreenX)
        ? Math.round(anchorScreenX - DESKTOP_DRAWER_WIDTH / 2)
        : Math.round(bounds.x + bounds.width / 2);
    const clampedX = Math.max(
      bounds.x + 14,
      Math.min(bounds.x + bounds.width - DESKTOP_DRAWER_WIDTH - 14, targetX)
    );
    const targetY = Math.max(
      bounds.y + TOPBAR_HEIGHT + 10,
      bottomEdge - 92 - DESKTOP_DRAWER_HEIGHT
    );

    const existing = this.windows.get('desktopdrawer');
    if (existing && !existing.isDestroyed()) {
      if (existing.isVisible()) {
        existing.hide();
      } else {
        existing.setPosition(clampedX, targetY);
        existing.show();
        existing.focus();
      }
      return;
    }
    const win = this.ensureOverlay('desktopdrawer');
    win.setPosition(clampedX, targetY);
  }

  expandTopbar(expanded: boolean): void {
    const topbar = this.windows.get('topbar');
    if (!topbar || topbar.isDestroyed() || this.topbarExpanded === expanded) return;
    this.topbarExpanded = expanded;
    const primary = screen.getPrimaryDisplay();
    const padTop = this.getSafeTopBleedPad(primary);
    // Expand across screen height while a menu is open so clicking anywhere outside dismisses it cleanly
    const nextHeight =
      padTop +
      (expanded ? Math.max(TOPBAR_DROPDOWN_HEIGHT, primary.bounds.height) : TOPBAR_HEIGHT);
    this.setBoundsIfChanged(topbar, {
      x: primary.bounds.x,
      y: primary.bounds.y - padTop,
      width: primary.bounds.width,
      height: nextHeight,
    });
    if (expanded) {
      topbar.setIgnoreMouseEvents(false);
    } else {
      topbar.setIgnoreMouseEvents(true, { forward: true });
    }
  }

  setIgnoreMouseForSender(webContentsId: number, ignore: boolean): void {
    for (const [role, win] of this.windows.entries()) {
      if (!win.isDestroyed() && win.webContents.id === webContentsId) {
        if (
          role === 'dock' ||
          role === 'desktopwidgets' ||
          (role === 'topbar' && !this.topbarExpanded)
        ) {
          win.setIgnoreMouseEvents(ignore, { forward: true });
        }
        return;
      }
    }
  }

  getWindowByWebContentsId(webContentsId: number): { role: OverlayRole; win: BrowserWindow } | null {
    for (const [role, win] of this.windows.entries()) {
      if (!win.isDestroyed() && win.webContents.id === webContentsId) {
        return { role, win };
      }
    }
    return null;
  }

  repositionOverlays(): void {
    const primary = screen.getPrimaryDisplay();
    const { bounds } = primary;
    const padTop = this.getSafeTopBleedPad(primary);
    const config = this.storage.loadConfig();

    const topbar = this.windows.get('topbar');
    if (topbar && !topbar.isDestroyed()) {
      this.setBoundsIfChanged(topbar, {
        x: bounds.x,
        y: bounds.y - padTop,
        width: bounds.width,
        height:
          padTop +
          (this.topbarExpanded ? Math.max(TOPBAR_DROPDOWN_HEIGHT, bounds.height) : TOPBAR_HEIGHT),
      });
    }

    const dock = this.windows.get('dock');
    if (dock && !dock.isDestroyed()) {
      const dockWidth = Math.min(bounds.width, 1440);
      const dockX = Math.round(bounds.x + (bounds.width - dockWidth) / 2);
      const bottomEdge = this.getEffectiveBottomEdge(primary, config);
      const dockY = padTop > 0 ? bounds.y - padTop : bottomEdge - DOCK_CANVAS_HEIGHT;
      const dockH = Math.max(DOCK_CANVAS_HEIGHT, bottomEdge - dockY);
      this.setBoundsIfChanged(dock, {
        x: dockX,
        y: dockY,
        width: dockWidth,
        height: dockH,
      });
    }

    const widgets = this.windows.get('desktopwidgets');
    if (widgets && !widgets.isDestroyed()) {
      const bottomEdge = this.getEffectiveBottomEdge(primary, config);
      const widgetX =
        config.widgetBarPosition === 'right'
          ? Math.round(bounds.x + bounds.width - DESKTOP_WIDGETS_WIDTH - 14)
          : Math.round(bounds.x + 14);
      const widgetY = bounds.y - padTop;
      const widgetH = Math.max(360, bottomEdge - widgetY - 92);
      this.setBoundsIfChanged(widgets, {
        x: widgetX,
        y: widgetY,
        width: DESKTOP_WIDGETS_WIDTH,
        height: widgetH,
      });
      if (config.widgetBarAlwaysOnTop) {
        widgets.setAlwaysOnTop(true, 'floating');
      } else {
        widgets.setAlwaysOnTop(false);
        win32.sendWindowToBottom(widgets.getNativeWindowHandle());
      }
    }

    this.syncTopAppBar(config);
  }

  applyConfig(next: BeautifierConfig): void {
    this.applySystemSettings(next);

    if (next.showTopBar) this.ensureOverlay('topbar');
    else this.closeOverlay('topbar');

    if (next.showDock) this.ensureOverlay('dock');
    else this.closeOverlay('dock');

    if (this.shouldShowWidgetBar(next)) this.ensureOverlay('desktopwidgets');
    else this.closeOverlay('desktopwidgets');

    for (const [role, win] of this.windows.entries()) {
      this.applyAcrylicToWindow(role, win, next);
    }

    if (next.gameMode) {
      this.setFullscreenHidden(true);
    } else if (!next.autoHideInFullscreen && this.hiddenForFullscreen) {
      this.setFullscreenHidden(false);
    } else if (!next.gameMode && this.hiddenForFullscreen) {
      // Check immediately if we exited Game Mode while not in a fullscreen app
      const primary = screen.getPrimaryDisplay();
      const physBounds = screen.dipToScreenRect(null, primary.bounds);
      const fs = next.autoHideInFullscreen
        ? win32.detectForegroundFullscreen(physBounds)
        : { fullscreen: false, hwnd: null, shiftedBorderless: false };
      if (!fs.fullscreen) {
        this.setFullscreenHidden(false);
      }
    }

    this.repositionOverlays();
    this.syncDockGlassCapture();
    this.syncWidgetsGlassCapture();
    // Re-check after taskbar ShowWindow settles
    setTimeout(() => {
      if (!this.isQuitting) {
        this.repositionOverlays();
        this.syncDockGlassCapture();
        this.syncWidgetsGlassCapture();
      }
    }, 120);
    this.broadcast(IPC_CHANNELS.CONFIG_CHANGED, next);
    this.refreshTrayMenu();
    void this.refreshDockItems(true);
    void this.refreshBackgroundTasks(true);
  }

  toggleGameMode(): void {
    const cur = this.storage.loadConfig();
    this.applyConfig(this.storage.updateConfig({ gameMode: !cur.gameMode }));
  }

  private applySystemSettings(config: BeautifierConfig): void {
    if (win32.isAvailable()) {
      win32.setWindowsTaskbarVisible(!config.hideWindowsTaskbar);
    }
    this.syncTopAppBar(config);
    void syncAutoLaunch(config.launchAtLogin);
  }

  private setFullscreenHidden(
    hidden: boolean,
    shiftedHwnd?: string | null,
    physBounds?: { x: number; y: number; width: number; height: number }
  ): void {
    if (this.hiddenForFullscreen === hidden) {
      // Even if already hidden, re-align a newly shifted borderless game window if needed
      if (hidden && shiftedHwnd && physBounds) {
        win32.removeTopAppBar();
        win32.realignBorderlessWindow(shiftedHwnd, physBounds);
      }
      return;
    }
    this.hiddenForFullscreen = hidden;
    const topbar = this.windows.get('topbar');
    const dock = this.windows.get('dock');
    const widgets = this.windows.get('desktopwidgets');

    if (hidden) {
      this.hidePopovers();
      this.stopDockGlassCapture();
      this.stopWidgetsGlassCapture();
      // CRITICAL: Release Windows TopBar AppBar immediately so fullscreen & borderless games get native y=0 alignment!
      win32.removeTopAppBar();
      if (shiftedHwnd && physBounds) {
        win32.realignBorderlessWindow(shiftedHwnd, physBounds);
      }
      if (topbar && !topbar.isDestroyed() && topbar.isVisible()) topbar.hide();
      if (dock && !dock.isDestroyed() && dock.isVisible()) dock.hide();
      if (widgets && !widgets.isDestroyed() && widgets.isVisible()) widgets.hide();
    } else {
      const cfg = this.storage.loadConfig();
      this.syncTopAppBar(cfg);
      if (cfg.showTopBar && topbar && !topbar.isDestroyed()) topbar.showInactive();
      if (cfg.showDock && dock && !dock.isDestroyed()) {
        dock.showInactive();
        this.syncDockGlassCapture();
      }
      if (this.shouldShowWidgetBar(cfg) && widgets && !widgets.isDestroyed()) {
        widgets.showInactive();
        if (!cfg.widgetBarAlwaysOnTop) {
          win32.sendWindowToBottom(widgets.getNativeWindowHandle());
        }
        this.syncWidgetsGlassCapture();
      }
    }
  }

  broadcast(channel: string, payload: unknown): void {
    for (const win of this.windows.values()) {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    }
  }

  getLatestDockItems(): DockItemView[] {
    return this.latestDockItems;
  }

  getLatestTelemetry(): SystemTelemetry {
    return this.latestTelemetry;
  }

  getLatestWallpaperSample(): WallpaperSample {
    return this.latestWallpaperSample;
  }

  private updateRecentUnpinnedSlots(
    pinnedExeKeys: Set<string>,
    running: ReturnType<typeof win32.listRunningWindows>,
    limit: number
  ): string[] {
    const now = Date.now();
    // Preserve Win32 EnumWindows Z-order (top-most / most-recently-used first)
    const activeKeysInOrder: string[] = [];
    const seen = new Set<string>();
    let fgKey: string | null = null;

    for (const win of running) {
      const k = normalizeExeKey(win.exePath);
      if (pinnedExeKeys.has(k)) continue;
      if (!seen.has(k)) {
        seen.add(k);
        activeKeysInOrder.push(k);
      }
      if (win.isForeground) {
        fgKey = k;
        this.recentLastActive.set(k, now);
      }
    }

    // Keep only still-running apps in existing slots (prevents jarring icon shuffling on clicks)
    let slots = this.recentUnpinnedSlots.filter((k) => seen.has(k));

    // Prune stale timestamps
    for (const k of this.recentLastActive.keys()) {
      if (!seen.has(k)) this.recentLastActive.delete(k);
    }

    // If a new unpinned foreground app isn't visible in the slots yet, replace the stalest slot
    if (fgKey && !slots.includes(fgKey)) {
      if (limit > 0 && slots.length >= limit) {
        let oldestIdx = slots.length - 1;
        let oldestTs = Number.POSITIVE_INFINITY;
        for (let i = 0; i < slots.length; i++) {
          const ts = this.recentLastActive.get(slots[i]) ?? 0;
          if (ts < oldestTs) {
            oldestTs = ts;
            oldestIdx = i;
          }
        }
        slots.splice(oldestIdx, 1);
      }
      slots.unshift(fgKey);
    }

    // Backfill remaining capacity from Z-order (most recently used windows first)
    for (const k of activeKeysInOrder) {
      if (limit > 0 && slots.length >= limit) break;
      if (!slots.includes(k)) {
        slots.push(k);
        if (!this.recentLastActive.has(k)) {
          this.recentLastActive.set(k, now - slots.length * 1000);
        }
      }
    }

    if (limit > 0 && slots.length > limit) {
      slots = slots.slice(0, limit);
    }

    this.recentUnpinnedSlots = slots;
    return slots;
  }

  async refreshDockItems(forceEmit = false): Promise<DockItemView[]> {
    const config = this.storage.loadConfig();
    const running = win32.listRunningWindows();
    const pinnedSet = new Set([
      ...config.pinnedApps.map((p) => normalizeExeKey(p.exePath)),
      ...config.dockRightPinnedApps.map((p) => normalizeExeKey(p.exePath)),
    ]);
    const orderedRecent = this.updateRecentUnpinnedSlots(
      pinnedSet,
      running,
      config.dockRecentLimit
    );
    const items = await buildDockItems(
      config.pinnedApps,
      config.dockRightPinnedApps,
      running,
      config.dockShowUnpinnedRunning,
      config.customDockIcons,
      config.dockRecentLimit,
      orderedRecent
    );

    const sig = JSON.stringify(
      items.map((i) => [
        i.key,
        i.section,
        i.pinned,
        i.isForeground,
        i.iconShape ?? '',
        i.hasCustomIcon ? i.iconDataUrl.slice(0, 48) : '',
        i.runningWindows.map((w) => [w.hwnd, w.isMinimized, w.title]),
      ])
    );

    this.latestDockItems = items;
    if (forceEmit || sig !== this.latestDockSig) {
      this.latestDockSig = sig;
      this.broadcast(IPC_CHANNELS.DOCK_ITEMS_CHANGED, items);
    }
    return items;
  }

  async refreshBackgroundTasks(forceEmit = false): Promise<BackgroundTaskItem[]> {
    const tasks = await listBackgroundTasks();
    const sig = JSON.stringify(
      tasks.map((t) => [t.key, t.hasVisibleWindow, t.processCount, t.windowTitle])
    );
    this.latestBgTasks = tasks;
    if (forceEmit || sig !== this.latestBgTasksSig) {
      this.latestBgTasksSig = sig;
      for (const role of ['topbar', 'backgroundtasks', 'settings'] as const) {
        const win = this.windows.get(role);
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.SYSTEM_BG_TASKS_CHANGED, tasks);
        }
      }
    }
    return tasks;
  }

  getLatestBackgroundTasks(): BackgroundTaskItem[] {
    return this.latestBgTasks;
  }

  private startPolling(): void {
    this.dockPollTimer = setInterval(() => {
      if (!this.isQuitting && this.windows.has('dock')) {
        void this.refreshDockItems(false);
      }
    }, 800);

    this.bgTasksPollTimer = setInterval(() => {
      if (this.isQuitting || this.hiddenForFullscreen) return;
      const cfg = this.storage.loadConfig();
      if (cfg.showTopBar && cfg.topbarTrayEnabled && this.windows.has('topbar')) {
        void this.refreshBackgroundTasks(false);
      }
    }, 2200);

    this.telemetryTimer = setInterval(() => {
      if (this.isQuitting) return;
      this.latestTelemetry = this.telemetry.collect();
      for (const role of ['topbar', 'controlcenter', 'widgetsdrawer'] as const) {
        const win = this.windows.get(role);
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, this.latestTelemetry);
        }
      }
    }, 1000);

    // Auto-hide TopBar, Dock & Widgets AND release TopBar AppBar when user runs fullscreen/borderless games or Game Mode
    this.fullscreenTimer = setInterval(() => {
      if (this.isQuitting) return;
      const cfg = this.storage.loadConfig();
      if (cfg.gameMode) {
        this.setFullscreenHidden(true);
        return;
      }
      if (!cfg.autoHideInFullscreen) {
        if (this.hiddenForFullscreen) this.setFullscreenHidden(false);
        return;
      }
      const primary = screen.getPrimaryDisplay();
      const physBounds = screen.dipToScreenRect(null, primary.bounds);
      const fs = win32.detectForegroundFullscreen(physBounds);
      this.setFullscreenHidden(
        fs.fullscreen,
        fs.shiftedBorderless ? fs.hwnd : null,
        physBounds
      );
    }, 400);

    // Read-only check if user changed their own Windows wallpaper (10s interval, mtime-cached)
    this.wallpaperTimer = setInterval(() => {
      if (this.isQuitting) return;
      const prev = this.latestWallpaperSample;
      const next = this.wallpaperSampler.sample();
      if (
        next.topbarLuminance !== prev.topbarLuminance ||
        next.dockBackdropDataUrl !== prev.dockBackdropDataUrl
      ) {
        this.latestWallpaperSample = next;
        this.broadcast(IPC_CHANNELS.SYSTEM_WALLPAPER_SAMPLE_CHANGED, next);
      }
    }, 10_000);
  }

  private bindDisplayEvents(): void {
    const onDisplayChange = () => this.repositionOverlays();
    screen.on('display-metrics-changed', onDisplayChange);
    screen.on('display-added', onDisplayChange);
    screen.on('display-removed', onDisplayChange);
  }

  private createTray(): void {
    const baseIcon = this.getAppIcon();
    const trayIcon = baseIcon.isEmpty()
      ? baseIcon
      : baseIcon.resize({ width: 16, height: 16, quality: 'best' });

    this.tray = new Tray(trayIcon);
    this.tray.setToolTip('AuraDesk 浅色液态玻璃桌面美化');
    this.tray.on('double-click', () => this.openSettings());
    this.refreshTrayMenu();
  }

  refreshTrayMenu(): void {
    if (!this.tray) return;
    const config = this.storage.loadConfig();

    const menu = Menu.buildFromTemplate([
      { label: '打开 AuraDesk 控制台', click: () => this.openSettings() },
      { label: '打开液态玻璃控制中心', click: () => this.toggleControlCenter() },
      { label: '打开小组件侧边栏', click: () => this.toggleWidgetsDrawer() },
      { label: '打开桌面快捷收纳栏', click: () => this.toggleDesktopDrawer() },
      { label: '后台任务管理', click: () => this.toggleBackgroundTasks() },
      { label: 'Windows 系统搜索 (Win+S)', click: () => win32.toggleSystemSearch() },
      { type: 'separator' },
      {
        label: '显示顶部菜单栏',
        type: 'checkbox',
        checked: config.showTopBar,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ showTopBar: item.checked }));
        },
      },
      {
        label: '顶栏全透明无底框',
        type: 'checkbox',
        checked: config.topbarTransparent,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ topbarTransparent: item.checked }));
        },
      },
      {
        label: '显示底部液态玻璃 Dock',
        type: 'checkbox',
        checked: config.showDock,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ showDock: item.checked }));
        },
      },
      {
        label: '显示桌面小组件栏',
        type: 'checkbox',
        checked: config.showWidgetBar,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ showWidgetBar: item.checked }));
        },
      },
      {
        label: '顶栏防遮挡（预留屏幕工作区）',
        type: 'checkbox',
        checked: config.topbarReserveSpace,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ topbarReserveSpace: item.checked }));
        },
      },
      {
        label: '游戏模式（暂停顶栏工作区与覆盖层）',
        type: 'checkbox',
        accelerator: 'Ctrl+Alt+G',
        checked: config.gameMode,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ gameMode: item.checked }));
        },
      },
      {
        label: '全屏应用自动隐藏顶栏与 Dock',
        type: 'checkbox',
        checked: config.autoHideInFullscreen,
        click: (item) => {
          this.applyConfig(this.storage.updateConfig({ autoHideInFullscreen: item.checked }));
        },
      },
      { type: 'separator' },
      {
        label: config.theme === 'light' ? '切换深色液态玻璃' : '切换浅色液态玻璃',
        click: () => {
          this.applyConfig(
            this.storage.updateConfig({ theme: config.theme === 'light' ? 'dark' : 'light' })
          );
        },
      },
      {
        label: config.hideWindowsTaskbar ? '恢复 Windows 原生任务栏' : '隐藏 Windows 原生任务栏',
        click: () => {
          this.applyConfig(
            this.storage.updateConfig({ hideWindowsTaskbar: !config.hideWindowsTaskbar })
          );
        },
      },
      { type: 'separator' },
      {
        label: '退出 AuraDesk（自动恢复任务栏）',
        click: () => app.quit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  reportDockGlassBounds(bounds: DockGlassBounds): void {
    if (
      !Number.isFinite(bounds.x) ||
      !Number.isFinite(bounds.y) ||
      !Number.isFinite(bounds.width) ||
      !Number.isFinite(bounds.height) ||
      bounds.width < 40 ||
      bounds.height < 24
    ) {
      return;
    }
    const prev = this.dockGlassBounds;
    // Capture covers the full fixed Dock window width, so ONLY vertical/size changes invalidate capture!
    // Horizontal magnification expansion never triggers recapture storms or UV jumps.
    const verticalChanged =
      !prev ||
      Math.abs(prev.y - bounds.y) >= 2 ||
      Math.abs(prev.height - bounds.height) >= 2;
    this.dockGlassBounds = bounds;
    if (verticalChanged) {
      this.lastGlassFingerprint = -1;
      this.glassUnchangedCount = 0;
      this.syncDockGlassCapture();
    }
  }

  reportWidgetsGlassBounds(bounds: DockGlassBounds): void {
    if (
      !Number.isFinite(bounds.x) ||
      !Number.isFinite(bounds.y) ||
      !Number.isFinite(bounds.width) ||
      !Number.isFinite(bounds.height) ||
      bounds.width < 40 ||
      bounds.height < 40
    ) {
      return;
    }
    const prev = this.widgetsGlassBounds;
    const changed =
      !prev ||
      Math.abs(prev.x - bounds.x) >= 2 ||
      Math.abs(prev.y - bounds.y) >= 2 ||
      Math.abs(prev.width - bounds.width) >= 2 ||
      Math.abs(prev.height - bounds.height) >= 2;
    this.widgetsGlassBounds = bounds;
    if (changed) {
      this.lastWidgetsGlassFingerprint = -1;
      this.widgetsGlassUnchangedCount = 0;
      this.syncWidgetsGlassCapture();
    }
  }

  private stopDockGlassCapture(): void {
    if (this.glassCaptureTimer) {
      clearTimeout(this.glassCaptureTimer);
      this.glassCaptureTimer = null;
    }
  }

  private stopWidgetsGlassCapture(): void {
    if (this.widgetsGlassCaptureTimer) {
      clearTimeout(this.widgetsGlassCaptureTimer);
      this.widgetsGlassCaptureTimer = null;
    }
  }

  private syncDockGlassCapture(): void {
    const dock = this.windows.get('dock');
    const cfg = this.storage.loadConfig();
    const wantLive =
      !this.isQuitting &&
      process.platform === 'win32' &&
      win32.isAvailable() &&
      cfg.showDock &&
      !cfg.dockScreenshotCompat &&
      !cfg.reduceMotion &&
      !this.hiddenForFullscreen &&
      !cfg.gameMode &&
      Boolean(dock && !dock.isDestroyed() && dock.isVisible());

    if (!dock || dock.isDestroyed()) {
      this.dockCaptureExcluded = false;
      this.stopDockGlassCapture();
      return;
    }

    if (wantLive) {
      if (!this.dockCaptureExcluded) {
        this.dockCaptureExcluded = win32.setWindowExcludeFromCapture(
          dock.getNativeWindowHandle(),
          true
        );
      }
      if (this.dockCaptureExcluded && !this.glassCaptureTimer) {
        this.lastGlassFingerprint = -1;
        this.glassUnchangedCount = 0;
        this.scheduleGlassCapture(20);
      }
    } else {
      this.stopDockGlassCapture();
      if (this.dockCaptureExcluded) {
        win32.setWindowExcludeFromCapture(dock.getNativeWindowHandle(), false);
        this.dockCaptureExcluded = false;
      }
    }
  }

  private syncWidgetsGlassCapture(): void {
    const widgets = this.windows.get('desktopwidgets');
    const cfg = this.storage.loadConfig();
    const wantLive =
      !this.isQuitting &&
      process.platform === 'win32' &&
      win32.isAvailable() &&
      this.shouldShowWidgetBar(cfg) &&
      !cfg.dockScreenshotCompat &&
      !cfg.reduceMotion &&
      !this.hiddenForFullscreen &&
      !cfg.gameMode &&
      Boolean(widgets && !widgets.isDestroyed() && widgets.isVisible());

    if (!widgets || widgets.isDestroyed()) {
      this.widgetsCaptureExcluded = false;
      this.stopWidgetsGlassCapture();
      return;
    }

    if (wantLive) {
      if (!this.widgetsCaptureExcluded) {
        this.widgetsCaptureExcluded = win32.setWindowExcludeFromCapture(
          widgets.getNativeWindowHandle(),
          true
        );
      }
      if (this.widgetsCaptureExcluded && !this.widgetsGlassCaptureTimer) {
        this.lastWidgetsGlassFingerprint = -1;
        this.widgetsGlassUnchangedCount = 0;
        this.scheduleWidgetsGlassCapture(35);
      }
    } else {
      this.stopWidgetsGlassCapture();
      if (this.widgetsCaptureExcluded) {
        win32.setWindowExcludeFromCapture(widgets.getNativeWindowHandle(), false);
        this.widgetsCaptureExcluded = false;
      }
    }
  }

  private scheduleGlassCapture(delayMs: number): void {
    if (this.isQuitting) return;
    if (this.glassCaptureTimer) clearTimeout(this.glassCaptureTimer);
    this.glassCaptureTimer = setTimeout(() => {
      this.glassCaptureTimer = null;
      this.captureDockGlassTick();
    }, delayMs);
  }

  private scheduleWidgetsGlassCapture(delayMs: number): void {
    if (this.isQuitting) return;
    if (this.widgetsGlassCaptureTimer) clearTimeout(this.widgetsGlassCaptureTimer);
    this.widgetsGlassCaptureTimer = setTimeout(() => {
      this.widgetsGlassCaptureTimer = null;
      this.captureWidgetsGlassTick();
    }, delayMs);
  }

  private captureDockGlassTick(): void {
    if (this.isQuitting || !this.dockCaptureExcluded) return;
    const dock = this.windows.get('dock');
    if (!dock || dock.isDestroyed() || !dock.isVisible()) return;
    const cfg = this.storage.loadConfig();
    if (cfg.dockScreenshotCompat || cfg.reduceMotion || this.hiddenForFullscreen || cfg.gameMode) {
      this.syncDockGlassCapture();
      return;
    }

    const primary = screen.getPrimaryDisplay();
    const pb = primary.bounds;
    const gb = this.dockGlassBounds;
    if (!gb) {
      this.scheduleGlassCapture(150);
      return;
    }

    // Capture the FULL fixed Dock window horizontal span so hover magnification NEVER changes capX/capW or causes UV flicker!
    const dockBounds = dock.getBounds();
    const padY = 24;
    const capX = Math.max(pb.x, Math.floor(dockBounds.x));
    const capRight = Math.min(pb.x + pb.width, Math.ceil(dockBounds.x + dockBounds.width));
    const capY = Math.max(pb.y, Math.floor(gb.y - padY));
    const capBottom = Math.min(pb.y + pb.height, Math.ceil(gb.y + gb.height + padY));
    const capW = Math.max(64, capRight - capX);
    const capH = Math.max(24, capBottom - capY);

    const phys = screen.dipToScreenRect(dock, { x: capX, y: capY, width: capW, height: capH });
    const dstW = 384;
    const dstH = 48;

    const frame = win32.captureScreenRegionRgba(
      phys.x,
      phys.y,
      phys.width,
      phys.height,
      dstW,
      dstH,
      'dock'
    );

    if (frame) {
      if (frame.fingerprint !== this.lastGlassFingerprint) {
        this.lastGlassFingerprint = frame.fingerprint;
        this.glassUnchangedCount = 0;
        dock.webContents.send(IPC_CHANNELS.DOCK_GLASS_FRAME, {
          width: dstW,
          height: dstH,
          capX,
          capY,
          capW,
          capH,
          rgba: frame.rgba,
        });
      } else {
        this.glassUnchangedCount++;
      }
    }

    // 24fps while video/wallpaper animates behind Dock; throttle down to ~5.5fps when static
    const nextDelay = this.glassUnchangedCount > 18 ? 180 : 42;
    this.scheduleGlassCapture(nextDelay);
  }

  private captureWidgetsGlassTick(): void {
    if (this.isQuitting || !this.widgetsCaptureExcluded) return;
    const widgets = this.windows.get('desktopwidgets');
    if (!widgets || widgets.isDestroyed() || !widgets.isVisible()) return;
    const cfg = this.storage.loadConfig();
    if (
      cfg.dockScreenshotCompat ||
      cfg.reduceMotion ||
      this.hiddenForFullscreen ||
      cfg.gameMode
    ) {
      this.syncWidgetsGlassCapture();
      return;
    }

    const primary = screen.getPrimaryDisplay();
    const pb = primary.bounds;
    const gb = this.widgetsGlassBounds;
    if (!gb) {
      this.scheduleWidgetsGlassCapture(180);
      return;
    }

    const pad = 20;
    const capX = Math.max(pb.x, Math.floor(gb.x - pad));
    const capY = Math.max(pb.y, Math.floor(gb.y - pad));
    const capRight = Math.min(pb.x + pb.width, Math.ceil(gb.x + gb.width + pad));
    const capBottom = Math.min(pb.y + pb.height, Math.ceil(gb.y + gb.height + pad));
    const capW = Math.max(48, capRight - capX);
    const capH = Math.max(48, capBottom - capY);

    const phys = screen.dipToScreenRect(widgets, { x: capX, y: capY, width: capW, height: capH });
    const dstW = 144;
    const dstH = 256;

    const frame = win32.captureScreenRegionRgba(
      phys.x,
      phys.y,
      phys.width,
      phys.height,
      dstW,
      dstH,
      'widgets'
    );

    if (frame) {
      if (frame.fingerprint !== this.lastWidgetsGlassFingerprint) {
        this.lastWidgetsGlassFingerprint = frame.fingerprint;
        this.widgetsGlassUnchangedCount = 0;
        widgets.webContents.send(IPC_CHANNELS.WIDGETS_GLASS_FRAME, {
          width: dstW,
          height: dstH,
          capX,
          capY,
          capW,
          capH,
          rgba: frame.rgba,
        });
      } else {
        this.widgetsGlassUnchangedCount++;
      }
    }

    const nextDelay = this.widgetsGlassUnchangedCount > 12 ? 320 : 85;
    this.scheduleWidgetsGlassCapture(nextDelay);
  }

  async shutdown(): Promise<void> {
    this.isQuitting = true;
    this.stopDockGlassCapture();
    this.stopWidgetsGlassCapture();
    if (this.dockPollTimer) clearInterval(this.dockPollTimer);
    if (this.bgTasksPollTimer) clearInterval(this.bgTasksPollTimer);
    if (this.telemetryTimer) clearInterval(this.telemetryTimer);
    if (this.fullscreenTimer) clearInterval(this.fullscreenTimer);
    if (this.wallpaperTimer) clearInterval(this.wallpaperTimer);
    this.volume.dispose();
    win32.disposeCaptureResources();
    win32.removeTopAppBar();
    win32.restoreTaskbarIfHidden();
    if (this.appBarWin && !this.appBarWin.isDestroyed()) {
      this.appBarWin.destroy();
    }
    this.appBarWin = null;
    for (const win of this.windows.values()) {
      if (!win.isDestroyed()) win.destroy();
    }
    this.windows.clear();
    this.tray?.destroy();
    this.tray = null;
    await this.storage.flushAll();
  }
}

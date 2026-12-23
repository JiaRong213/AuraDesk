import { app, dialog, ipcMain, nativeImage, screen, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { TOPBAR_HEIGHT } from '../shared/defaults';
import { IPC_CHANNELS } from '../shared/ipc';
import type { PinnedApp, SystemInfo } from '../shared/types';
import {
  focusBackgroundTask,
  launchExternalApp,
  listBackgroundTasks,
  normalizeExeKey,
  openWindowsRecycleBin,
  quitBackgroundTask,
  resolveAppFilePath,
} from './appsService';
import type { OverlayManager } from './overlayManager';
import type { StorageService } from './storage';
import {
  getAutoLaunchStatus,
  isValidWinSettingsPage,
  openWindowsSystemSettings,
  openWindowsTaskManager,
  readDesktopDrawer,
  readFolderStack,
  resolveDesktopPaths,
  resolveStackFolderPath,
  runWindowsQuickAction,
  syncAutoLaunch,
} from './systemControls';
import { isValidMediaAction, isValidSnapMode } from './validators';
import { win32 } from './win32';

export function registerIpcHandlers(
  overlays: OverlayManager,
  storage: StorageService
): void {
  // Config
  ipcMain.handle(IPC_CHANNELS.CONFIG_GET, () => storage.loadConfig());

  ipcMain.handle(IPC_CHANNELS.CONFIG_UPDATE, (_event, patch: unknown) => {
    const next = storage.updateConfig(patch);
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.CONFIG_RESET, () => {
    const fresh = storage.resetConfig();
    overlays.applyConfig(fresh);
    return fresh;
  });

  // User-chosen custom top-left menu icon (local SVG or PNG)
  ipcMain.handle(IPC_CHANNELS.CONFIG_PICK_BRAND_ICON, async () => {
    const res = await dialog.showOpenDialog({
      title: '选择顶部菜单栏左上角自定义图标（SVG / PNG）',
      properties: ['openFile'],
      filters: [{ name: '图标图片', extensions: ['svg', 'png', 'ico'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 512 * 1024) return null;
      const ext = path.extname(filePath).toLowerCase();
      let dataUrl: string | null = null;
      if (ext === '.svg') {
        const raw = fs.readFileSync(filePath, 'utf8');
        dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
      } else {
        const img = nativeImage.createFromPath(filePath);
        if (!img.isEmpty()) {
          dataUrl = img.resize({ width: 32, height: 32, quality: 'best' }).toDataURL();
        }
      }
      if (!dataUrl) return null;
      const next = storage.updateConfig({ topbarCustomIconDataUrl: dataUrl });
      overlays.applyConfig(next);
      return next;
    } catch {
      return null;
    }
  });

  // User-chosen folder for Dock Folder Stack
  ipcMain.handle(IPC_CHANNELS.CONFIG_PICK_STACK_FOLDER, async () => {
    const res = await dialog.showOpenDialog({
      title: '选择 Dock 右侧文件夹栈绑定的目录',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const next = storage.updateConfig({ dockFolderPath: res.filePaths[0] });
    overlays.applyConfig(next);
    return next;
  });

  // Dock & Real Windows Apps
  ipcMain.handle(IPC_CHANNELS.DOCK_GET_ITEMS, async () => {
    const current = overlays.getLatestDockItems();
    return current.length > 0 ? current : overlays.refreshDockItems(false);
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_ACTIVATE_ITEM, async (_event, key: unknown) => {
    if (typeof key !== 'string' || !key) return;
    const items = overlays.getLatestDockItems();
    const target = items.find((item) => item.key === key);
    if (!target) return;

    if (target.runningWindows.length === 0) {
      await launchExternalApp(target.exePath, target.args);
      setTimeout(() => void overlays.refreshDockItems(true), 600);
      return;
    }

    const activeWin = target.runningWindows.find((w) => w.isForeground);
    if (activeWin) {
      win32.minimizeWindow(activeWin.hwnd);
    } else {
      const candidate =
        target.runningWindows.find((w) => !w.isMinimized) ?? target.runningWindows[0];
      win32.focusWindow(candidate.hwnd);
    }
    setTimeout(() => void overlays.refreshDockItems(true), 180);
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_LAUNCH_NEW, async (_event, exePath: unknown, args: unknown) => {
    if (typeof exePath !== 'string' || !exePath) return;
    await launchExternalApp(exePath, typeof args === 'string' ? args : undefined);
    setTimeout(() => void overlays.refreshDockItems(true), 600);
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_MINIMIZE_HWND, (_event, hwnd: unknown) => {
    if (typeof hwnd !== 'string' || !hwnd) return;
    win32.minimizeWindow(hwnd);
    setTimeout(() => void overlays.refreshDockItems(true), 160);
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_CLOSE_HWND, (_event, hwnd: unknown) => {
    if (typeof hwnd !== 'string' || !hwnd) return;
    win32.closeWindow(hwnd);
    setTimeout(() => void overlays.refreshDockItems(true), 300);
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_PIN_APP, (_event, payload: unknown) => {
    if (typeof payload !== 'object' || payload === null) return storage.loadConfig();
    const raw = payload as Partial<PinnedApp>;
    if (typeof raw.exePath !== 'string' || !raw.exePath.trim()) return storage.loadConfig();

    const current = storage.loadConfig();
    const norm = normalizeExeKey(raw.exePath);
    if (current.pinnedApps.some((p) => normalizeExeKey(p.exePath) === norm)) {
      return current;
    }

    const nextPinned: PinnedApp[] = [
      ...current.pinnedApps,
      {
        id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '应用',
        exePath: raw.exePath.trim(),
        args: typeof raw.args === 'string' ? raw.args : undefined,
      },
    ];
    const next = storage.updateConfig({ pinnedApps: nextPinned });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_UNPIN_APP, (_event, idOrExe: unknown) => {
    if (typeof idOrExe !== 'string' || !idOrExe) return storage.loadConfig();
    const current = storage.loadConfig();
    const lower = idOrExe.toLowerCase();
    const nextPinned = current.pinnedApps.filter(
      (p) => p.id !== idOrExe && normalizeExeKey(p.exePath) !== lower
    );
    const next = storage.updateConfig({ pinnedApps: nextPinned });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_REORDER_PINNED, (_event, ids: unknown) => {
    if (!Array.isArray(ids)) return storage.loadConfig();
    const current = storage.loadConfig();
    const map = new Map(current.pinnedApps.map((p) => [p.id, p]));
    const reordered: PinnedApp[] = [];
    for (const id of ids) {
      if (typeof id === 'string' && map.has(id)) {
        reordered.push(map.get(id)!);
        map.delete(id);
      }
    }
    for (const rest of map.values()) reordered.push(rest);
    const next = storage.updateConfig({ pinnedApps: reordered });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_PICK_APP_DIALOG, async () => {
    const res = await dialog.showOpenDialog({
      title: '选择要固定到 Dock 的 Windows 应用或快捷方式',
      properties: ['openFile'],
      filters: [
        { name: 'Windows 应用与快捷方式', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const resolved = resolveAppFilePath(res.filePaths[0]);
    const current = storage.loadConfig();
    const norm = normalizeExeKey(resolved.exePath);
    if (current.pinnedApps.some((p) => normalizeExeKey(p.exePath) === norm)) return current;
    const nextPinned: PinnedApp[] = [
      ...current.pinnedApps,
      {
        id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: resolved.name,
        exePath: resolved.exePath,
        args: resolved.args,
      },
    ];
    const next = storage.updateConfig({ pinnedApps: nextPinned });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_PIN_RIGHT_APP, (_event, payload: unknown) => {
    if (typeof payload !== 'object' || payload === null) return storage.loadConfig();
    const raw = payload as Partial<PinnedApp>;
    if (typeof raw.exePath !== 'string' || !raw.exePath.trim()) return storage.loadConfig();

    const current = storage.loadConfig();
    const norm = normalizeExeKey(raw.exePath);
    if (current.dockRightPinnedApps.some((p) => normalizeExeKey(p.exePath) === norm)) {
      return current;
    }

    // Remove from left pinned list if moving across sections so the app never duplicates
    const nextLeft = current.pinnedApps.filter((p) => normalizeExeKey(p.exePath) !== norm);
    const nextRight: PinnedApp[] = [
      ...current.dockRightPinnedApps,
      {
        id: `rpin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '应用',
        exePath: raw.exePath.trim(),
        args: typeof raw.args === 'string' ? raw.args : undefined,
      },
    ];
    const next = storage.updateConfig({
      pinnedApps: nextLeft,
      dockRightPinnedApps: nextRight,
    });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_UNPIN_RIGHT_APP, (_event, idOrExe: unknown) => {
    if (typeof idOrExe !== 'string' || !idOrExe) return storage.loadConfig();
    const current = storage.loadConfig();
    const lower = idOrExe.toLowerCase();
    const nextRight = current.dockRightPinnedApps.filter(
      (p) => p.id !== idOrExe && normalizeExeKey(p.exePath) !== lower
    );
    const next = storage.updateConfig({ dockRightPinnedApps: nextRight });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_REORDER_RIGHT_PINNED, (_event, ids: unknown) => {
    if (!Array.isArray(ids)) return storage.loadConfig();
    const current = storage.loadConfig();
    const map = new Map(current.dockRightPinnedApps.map((p) => [p.id, p]));
    const reordered: PinnedApp[] = [];
    for (const id of ids) {
      if (typeof id === 'string' && map.has(id)) {
        reordered.push(map.get(id)!);
        map.delete(id);
      }
    }
    for (const rest of map.values()) reordered.push(rest);
    const next = storage.updateConfig({ dockRightPinnedApps: reordered });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_PICK_RIGHT_APP_DIALOG, async () => {
    const res = await dialog.showOpenDialog({
      title: '选择要添加到 Dock 右侧区的应用或快捷方式',
      properties: ['openFile'],
      filters: [
        { name: 'Windows 应用与快捷方式', extensions: ['exe', 'lnk', 'bat', 'cmd'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const resolved = resolveAppFilePath(res.filePaths[0]);
    const current = storage.loadConfig();
    const norm = normalizeExeKey(resolved.exePath);
    if (current.dockRightPinnedApps.some((p) => normalizeExeKey(p.exePath) === norm)) {
      return current;
    }
    const nextLeft = current.pinnedApps.filter((p) => normalizeExeKey(p.exePath) !== norm);
    const nextRight: PinnedApp[] = [
      ...current.dockRightPinnedApps,
      {
        id: `rpin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: resolved.name,
        exePath: resolved.exePath,
        args: resolved.args,
      },
    ];
    const next = storage.updateConfig({
      pinnedApps: nextLeft,
      dockRightPinnedApps: nextRight,
    });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(
    IPC_CHANNELS.DOCK_MOVE_PINNED_SECTION,
    (_event, idOrExe: unknown, targetSection: unknown) => {
      if (
        typeof idOrExe !== 'string' ||
        !idOrExe ||
        (targetSection !== 'left' && targetSection !== 'right')
      ) {
        return storage.loadConfig();
      }
      const current = storage.loadConfig();
      const lower = idOrExe.toLowerCase();
      if (targetSection === 'right') {
        const match = current.pinnedApps.find(
          (p) => p.id === idOrExe || normalizeExeKey(p.exePath) === lower
        );
        if (!match) return current;
        const norm = normalizeExeKey(match.exePath);
        const nextLeft = current.pinnedApps.filter((p) => p.id !== match.id);
        const nextRight = current.dockRightPinnedApps.some(
          (p) => normalizeExeKey(p.exePath) === norm
        )
          ? current.dockRightPinnedApps
          : [...current.dockRightPinnedApps, { ...match, id: `rpin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }];
        const next = storage.updateConfig({
          pinnedApps: nextLeft,
          dockRightPinnedApps: nextRight,
        });
        overlays.applyConfig(next);
        return next;
      }
      const match = current.dockRightPinnedApps.find(
        (p) => p.id === idOrExe || normalizeExeKey(p.exePath) === lower
      );
      if (!match) return current;
      const norm = normalizeExeKey(match.exePath);
      const nextRight = current.dockRightPinnedApps.filter((p) => p.id !== match.id);
      const nextLeft = current.pinnedApps.some((p) => normalizeExeKey(p.exePath) === norm)
        ? current.pinnedApps
        : [...current.pinnedApps, { ...match, id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }];
      const next = storage.updateConfig({
        pinnedApps: nextLeft,
        dockRightPinnedApps: nextRight,
      });
      overlays.applyConfig(next);
      return next;
    }
  );

  ipcMain.handle(IPC_CHANNELS.DOCK_PICK_CUSTOM_ICON, async (_event, rawKey: unknown) => {
    if (typeof rawKey !== 'string' || !rawKey.trim() || rawKey.length > 500) return null;
    const key = rawKey.trim().toLowerCase();
    const res = await dialog.showOpenDialog({
      title: '选择自定义 Dock 应用图标（PNG / SVG / ICO / WebP / JPG）',
      properties: ['openFile'],
      filters: [{ name: '图标图片', extensions: ['png', 'svg', 'ico', 'webp', 'jpg', 'jpeg'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > 4 * 1024 * 1024) return null;
      const ext = path.extname(filePath).toLowerCase();
      let dataUrl: string | null = null;
      if (ext === '.svg') {
        if (stat.size > 260 * 1024) return null;
        const raw = fs.readFileSync(filePath, 'utf8');
        dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
      } else {
        const img = nativeImage.createFromPath(filePath);
        if (!img.isEmpty()) {
          const sz = img.getSize();
          const maxDim = Math.max(sz.width, sz.height);
          const resized =
            maxDim > 128
              ? sz.width >= sz.height
                ? img.resize({ width: 128, quality: 'best' })
                : img.resize({ height: 128, quality: 'best' })
              : img;
          dataUrl = resized.toDataURL();
        }
      }
      if (!dataUrl || dataUrl.length > 350_000) return null;
      const current = storage.loadConfig();
      const nextIcons = { ...current.customDockIcons, [key]: dataUrl };
      const next = storage.updateConfig({ customDockIcons: nextIcons });
      overlays.applyConfig(next);
      return next;
    } catch {
      return null;
    }
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_RESET_CUSTOM_ICON, (_event, rawKey: unknown) => {
    if (typeof rawKey !== 'string' || !rawKey.trim()) return storage.loadConfig();
    const key = rawKey.trim().toLowerCase();
    const current = storage.loadConfig();
    if (!(key in current.customDockIcons)) return current;
    const nextIcons = { ...current.customDockIcons };
    delete nextIcons[key];
    const next = storage.updateConfig({ customDockIcons: nextIcons });
    overlays.applyConfig(next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.DOCK_OPEN_RECYCLE_BIN, () => {
    openWindowsRecycleBin();
  });

  ipcMain.on(IPC_CHANNELS.DOCK_REPORT_GLASS_BOUNDS, (_event, bounds: unknown) => {
    if (typeof bounds === 'object' && bounds !== null) {
      const b = bounds as Record<string, unknown>;
      if (
        typeof b.x === 'number' &&
        typeof b.y === 'number' &&
        typeof b.width === 'number' &&
        typeof b.height === 'number'
      ) {
        overlays.reportDockGlassBounds({
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
        });
      }
    }
  });

  ipcMain.on(IPC_CHANNELS.WIDGETS_REPORT_GLASS_BOUNDS, (_event, bounds: unknown) => {
    if (typeof bounds === 'object' && bounds !== null) {
      const b = bounds as Record<string, unknown>;
      if (
        typeof b.x === 'number' &&
        typeof b.y === 'number' &&
        typeof b.width === 'number' &&
        typeof b.height === 'number'
      ) {
        overlays.reportWidgetsGlassBounds({
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
        });
      }
    }
  });

  // Folder Stack
  ipcMain.handle(IPC_CHANNELS.STACK_GET_VIEW, () => {
    const cfg = storage.loadConfig();
    return readFolderStack(cfg.dockFolderPath);
  });

  ipcMain.handle(IPC_CHANNELS.STACK_OPEN_ITEM, async (_event, fullPath: unknown) => {
    if (typeof fullPath !== 'string' || !fullPath.trim()) return;
    const cfg = storage.loadConfig();
    const rootDir = path.resolve(resolveStackFolderPath(cfg.dockFolderPath));
    const resolved = path.resolve(fullPath);
    if (!resolved.toLowerCase().startsWith(rootDir.toLowerCase())) return;
    await shell.openPath(resolved);
  });

  ipcMain.handle(IPC_CHANNELS.STACK_OPEN_FOLDER, async () => {
    const cfg = storage.loadConfig();
    const rootDir = resolveStackFolderPath(cfg.dockFolderPath);
    await shell.openPath(rootDir);
  });

  // Desktop Shortcut Organizer Drawer
  const isInsideDesktop = (fullPath: string): string | null => {
    const { userDesktopPath, publicDesktopPath } = resolveDesktopPaths();
    const resolved = path.resolve(fullPath);
    const low = resolved.toLowerCase();
    const allowedRoots = [userDesktopPath, publicDesktopPath]
      .filter(Boolean)
      .map((d) => path.resolve(d).toLowerCase());
    return allowedRoots.some((r) => low === r || low.startsWith(`${r}${path.sep}`))
      ? resolved
      : null;
  };

  ipcMain.handle(IPC_CHANNELS.DRAWER_GET_VIEW, () => readDesktopDrawer());

  ipcMain.handle(IPC_CHANNELS.DRAWER_OPEN_ITEM, async (_event, fullPath: unknown) => {
    if (typeof fullPath !== 'string' || !fullPath.trim()) return;
    const safePath = isInsideDesktop(fullPath);
    if (!safePath) return;
    await shell.openPath(safePath);
  });

  ipcMain.handle(IPC_CHANNELS.DRAWER_REVEAL_ITEM, (_event, fullPath: unknown) => {
    if (typeof fullPath !== 'string' || !fullPath.trim()) return;
    const safePath = isInsideDesktop(fullPath);
    if (!safePath) return;
    shell.showItemInFolder(safePath);
  });

  ipcMain.handle(IPC_CHANNELS.DRAWER_OPEN_DESKTOP_FOLDER, async () => {
    const { userDesktopPath } = resolveDesktopPaths();
    if (userDesktopPath) await shell.openPath(userDesktopPath);
  });

  // System Telemetry, Volume, Media, Snapping & Wallpaper Sample
  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_TELEMETRY, () => overlays.getLatestTelemetry());
  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_WALLPAPER_SAMPLE, () =>
    overlays.getLatestWallpaperSample()
  );

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SET_VOLUME, async (_event, level: unknown) => {
    if (typeof level !== 'number' || !Number.isFinite(level)) {
      return overlays.volume.getCached();
    }
    const next = await overlays.volume.setLevel(level);
    overlays.broadcast(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, {
      ...overlays.getLatestTelemetry(),
      volume: next,
    });
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_TOGGLE_MUTE, async () => {
    const next = await overlays.volume.toggleMute();
    overlays.broadcast(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, {
      ...overlays.getLatestTelemetry(),
      volume: next,
    });
    return next;
  });

  const isSafeDeviceId = (val: unknown): val is string =>
    typeof val === 'string' &&
    val.trim().length > 0 &&
    val.length <= 256 &&
    !/[\r\n]/.test(val);

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_CONTROL_HUB, () => overlays.volume.refreshHub());

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SET_MIC_VOLUME, (_event, level: unknown) => {
    if (typeof level !== 'number' || !Number.isFinite(level)) {
      return overlays.volume.getCachedHub();
    }
    return overlays.volume.setMicLevel(level);
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_TOGGLE_MIC_MUTE, () => overlays.volume.toggleMicMute());

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SET_AUDIO_OUTPUT, async (_event, deviceId: unknown) => {
    if (!isSafeDeviceId(deviceId)) return overlays.volume.getCachedHub();
    const hub = await overlays.volume.setDefaultOutput(deviceId.trim());
    overlays.broadcast(IPC_CHANNELS.SYSTEM_TELEMETRY_CHANGED, {
      ...overlays.getLatestTelemetry(),
      volume: hub.volume,
    });
    return hub;
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SET_AUDIO_INPUT, (_event, deviceId: unknown) => {
    if (!isSafeDeviceId(deviceId)) return overlays.volume.getCachedHub();
    return overlays.volume.setDefaultInput(deviceId.trim());
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SET_BRIGHTNESS, (_event, level: unknown) => {
    if (typeof level !== 'number' || !Number.isFinite(level)) {
      return overlays.volume.getCachedHub();
    }
    return overlays.volume.setBrightness(level);
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_RUN_QUICK_ACTION, (event, action: unknown) => {
    if (action !== 'quickSettings' && action !== 'project' && action !== 'screenshot') return;
    const found = overlays.getWindowByWebContentsId(event.sender.id);
    if (found && found.role === 'controlcenter') {
      found.win.hide();
    }
    runWindowsQuickAction(action);
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SEND_MEDIA_KEY, (_event, action: unknown) => {
    if (isValidMediaAction(action)) {
      win32.sendMediaKey(action);
    }
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SNAP_ACTIVE, (_event, mode: unknown) => {
    if (!isValidSnapMode(mode)) return;
    const fg = win32.getForegroundInfo();
    const targetHwnd = fg.hwnd ?? overlays.getLatestTelemetry().activeHwnd;
    if (!targetHwnd) return;
    const workArea = screen.getPrimaryDisplay().workArea;
    const cfg = storage.loadConfig();
    const topOffset = cfg.showTopBar ? TOPBAR_HEIGHT : 0;
    win32.snapWindow(targetHwnd, mode, {
      x: workArea.x,
      y: workArea.y + topOffset,
      width: workArea.width,
      height: Math.max(300, workArea.height - topOffset),
    });
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SHOW_DESKTOP, () => win32.toggleShowDesktop());
  ipcMain.handle(IPC_CHANNELS.SYSTEM_TOGGLE_START_MENU, () => win32.toggleStartMenu());
  ipcMain.handle(IPC_CHANNELS.SYSTEM_TOGGLE_SEARCH, () => win32.toggleSystemSearch());
  ipcMain.handle(IPC_CHANNELS.SYSTEM_LOCK_SCREEN, () => win32.lockWorkStation());
  ipcMain.handle(IPC_CHANNELS.SYSTEM_OPEN_TASK_MANAGER, () => openWindowsTaskManager());

  ipcMain.handle(IPC_CHANNELS.SYSTEM_OPEN_WIN_SETTINGS, (_event, page: unknown) => {
    if (isValidWinSettingsPage(page)) {
      openWindowsSystemSettings(page);
    }
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_LIST_BG_TASKS, () => listBackgroundTasks());

  ipcMain.handle(
    IPC_CHANNELS.SYSTEM_QUIT_BG_TASK,
    async (_event, exePath: unknown, force: unknown) => {
      if (typeof exePath !== 'string' || !exePath.trim()) {
        return { ok: false, tasks: await listBackgroundTasks() };
      }
      const ok = await quitBackgroundTask(exePath.trim(), force === true);
      await new Promise((r) => setTimeout(r, 260));
      void overlays.refreshDockItems(true);
      const tasks = await overlays.refreshBackgroundTasks(true);
      return { ok, tasks };
    }
  );

  ipcMain.handle(IPC_CHANNELS.SYSTEM_FOCUS_BG_TASK, async (_event, exePath: unknown) => {
    if (typeof exePath !== 'string' || !exePath.trim()) return false;
    const ok = await focusBackgroundTask(exePath.trim());
    setTimeout(() => void overlays.refreshDockItems(true), 220);
    return ok;
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_LAUNCH_PATH, async (_event, targetPath: unknown, args: unknown) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) return;
    await launchExternalApp(targetPath.trim(), typeof args === 'string' ? args : undefined);
    setTimeout(() => void overlays.refreshDockItems(true), 600);
  });

  // Overlay Controls
  ipcMain.on(IPC_CHANNELS.OVERLAY_SET_IGNORE_MOUSE, (event, ignore: unknown) => {
    if (typeof ignore === 'boolean') {
      overlays.setIgnoreMouseForSender(event.sender.id, ignore);
    }
  });

  ipcMain.on(IPC_CHANNELS.OVERLAY_EXPAND_TOPBAR, (_event, expanded: unknown) => {
    if (typeof expanded === 'boolean') {
      overlays.expandTopbar(expanded);
    }
  });

  ipcMain.handle(IPC_CHANNELS.OVERLAY_OPEN_SETTINGS, (_event, section: unknown) => {
    overlays.openSettings(typeof section === 'string' ? section : undefined);
  });

  ipcMain.handle(IPC_CHANNELS.OVERLAY_CLOSE_SELF, (event) => {
    const found = overlays.getWindowByWebContentsId(event.sender.id);
    if (!found) return;
    if (
      found.role === 'controlcenter' ||
      found.role === 'widgetsdrawer' ||
      found.role === 'folderstack' ||
      found.role === 'desktopdrawer' ||
      found.role === 'backgroundtasks'
    ) {
      found.win.hide();
    } else if (found.role === 'settings') {
      found.win.close();
    }
  });

  ipcMain.handle(IPC_CHANNELS.OVERLAY_MINIMIZE_SELF, (event) => {
    const found = overlays.getWindowByWebContentsId(event.sender.id);
    if (found && found.role === 'settings') {
      found.win.minimize();
    }
  });

  ipcMain.handle(IPC_CHANNELS.OVERLAY_TOGGLE_CONTROL_CENTER, () => overlays.toggleControlCenter());
  ipcMain.handle(IPC_CHANNELS.OVERLAY_TOGGLE_WIDGETS_DRAWER, () => overlays.toggleWidgetsDrawer());
  ipcMain.handle(IPC_CHANNELS.OVERLAY_TOGGLE_FOLDER_STACK, (_event, anchorX: unknown) => {
    overlays.toggleFolderStack(typeof anchorX === 'number' ? anchorX : undefined);
  });
  ipcMain.handle(IPC_CHANNELS.OVERLAY_TOGGLE_DESKTOP_DRAWER, (_event, anchorX: unknown) => {
    overlays.toggleDesktopDrawer(typeof anchorX === 'number' ? anchorX : undefined);
  });
  ipcMain.handle(IPC_CHANNELS.OVERLAY_TOGGLE_BG_TASKS, (_event, anchorX: unknown) => {
    overlays.toggleBackgroundTasks(typeof anchorX === 'number' ? anchorX : undefined);
  });

  // App Info & Lifecycle
  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, (): SystemInfo => ({
    appName: 'AuraDesk Liquid Glass',
    appVersion: app.getVersion(),
    electron: process.versions.electron ?? 'unknown',
    chrome: process.versions.chrome ?? 'unknown',
    node: process.versions.node ?? 'unknown',
    platform: process.platform,
    arch: process.arch,
    userDataPath: storage.getDataDir(),
    win32Available: win32.isAvailable(),
  }));

  ipcMain.handle(IPC_CHANNELS.APP_GET_AUTO_LAUNCH_STATUS, () => {
    const cfg = storage.loadConfig();
    return getAutoLaunchStatus(cfg.launchAtLogin);
  });

  ipcMain.handle(IPC_CHANNELS.APP_REPAIR_AUTO_LAUNCH, async () => {
    const cfg = storage.loadConfig();
    await syncAutoLaunch(cfg.launchAtLogin);
    return getAutoLaunchStatus(cfg.launchAtLogin);
  });

  ipcMain.handle(IPC_CHANNELS.APP_QUIT, () => app.quit());
}

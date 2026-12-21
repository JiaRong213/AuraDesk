import { app, nativeImage, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BackgroundTaskItem,
  DockIconShape,
  DockItemView,
  DockRecentLimit,
  PinnedApp,
  RunningWindowInfo,
} from '../shared/types';
import { friendlyAppName, win32 } from './win32';

export interface ResolvedAppIcon {
  dataUrl: string;
  shape: DockIconShape;
  isFallback?: boolean;
}

const iconCache = new Map<string, ResolvedAppIcon>();
const iconPending = new Map<string, Promise<ResolvedAppIcon>>();

const MONOGRAM_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#38bdf8', '#0284c7'],
  ['#818cf8', '#4f46e5'],
  ['#34d399', '#059669'],
  ['#fb7185', '#e11d48'],
  ['#fbbf24', '#d97706'],
  ['#a78bfa', '#7c3aed'],
  ['#2dd4bf', '#0d9488'],
  ['#60a5fa', '#2563eb'],
];

function escapeSvgText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createMonogramIcon(label: string): ResolvedAppIcon {
  const clean = (label || 'A').trim();
  const match = clean.match(/[\p{L}\p{N}]/u);
  const glyph = escapeSvgText((match ? match[0] : 'A').toUpperCase());
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) | 0;
  }
  const [c1, c2] = MONOGRAM_PALETTES[Math.abs(hash) % MONOGRAM_PALETTES.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient><linearGradient id="s" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/><stop offset="55%" stop-color="#ffffff" stop-opacity="0"/></linearGradient></defs><rect width="128" height="128" rx="28" fill="url(#g)"/><rect width="128" height="68" rx="28" fill="url(#s)"/><text x="64" y="68" text-anchor="middle" dominant-baseline="central" font-family="Segoe UI, Microsoft YaHei UI, sans-serif" font-size="60" font-weight="700" fill="#ffffff">${glyph}</text></svg>`;
  return {
    dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    shape: 'full-squircle',
    isFallback: true,
  };
}

function sampleRegionAlpha(
  bgra: Buffer,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius = 1
): number {
  let maxA = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    const y = Math.max(0, Math.min(height - 1, cy + dy));
    for (let dx = -radius; dx <= radius; dx++) {
      const x = Math.max(0, Math.min(width - 1, cx + dx));
      const a = bgra[(y * width + x) * 4 + 3];
      if (a > maxA) maxA = a;
    }
  }
  return maxA;
}

function processIconBgra(bgra: Buffer, width: number, height: number): ResolvedAppIcon | null {
  if (width <= 0 || height <= 0 || bgra.length < width * height * 4) return null;

  const findBounds = (alphaThreshold: number) => {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let opaqueCount = 0;
    for (let y = 0; y < height; y++) {
      const rowOff = y * width * 4;
      for (let x = 0; x < width; x++) {
        if (bgra[rowOff + x * 4 + 3] > alphaThreshold) {
          opaqueCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return { minX, minY, maxX, maxY, opaqueCount };
  };

  let bounds = findBounds(48);
  if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) {
    bounds = findBounds(8);
  }
  if (bounds.maxX < bounds.minX || bounds.maxY < bounds.minY) return null;

  const boxW = bounds.maxX - bounds.minX + 1;
  const boxH = bounds.maxY - bounds.minY + 1;
  const aspect = Math.min(boxW, boxH) / Math.max(boxW, boxH);
  const fill = bounds.opaqueCount / (boxW * boxH);

  const midX = Math.round((bounds.minX + bounds.maxX) / 2);
  const midY = Math.round((bounds.minY + bounds.maxY) / 2);
  const insetX = Math.max(1, Math.round(boxW * 0.05));
  const insetY = Math.max(1, Math.round(boxH * 0.05));

  const topSolid = sampleRegionAlpha(bgra, width, height, midX, bounds.minY + insetY) > 160;
  const bottomSolid = sampleRegionAlpha(bgra, width, height, midX, bounds.maxY - insetY) > 160;
  const leftSolid = sampleRegionAlpha(bgra, width, height, bounds.minX + insetX, midY) > 160;
  const rightSolid = sampleRegionAlpha(bgra, width, height, bounds.maxX - insetX, midY) > 160;

  // Full-bleed Apple/modern squircle icons have aspect >= 0.90, fill >= 0.86, and all 4 edge midpoints solid
  // (circles have fill ≈ π/4 ≈ 0.785; flat folders have aspect <= 0.88; ribbons/cutouts have fill < 0.80)
  const isFullSquircle =
    aspect >= 0.9 && fill >= 0.86 && topSolid && bottomSolid && leftSolid && rightSolid;
  const shape: DockIconShape = isFullSquircle ? 'full-squircle' : 'shaped';

  let outW: number;
  let outH: number;
  let outBuf: Buffer;

  if (isFullSquircle) {
    outW = boxW;
    outH = boxH;
    outBuf = Buffer.alloc(outW * outH * 4);
    for (let y = 0; y < outH; y++) {
      const srcStart = ((bounds.minY + y) * width + bounds.minX) * 4;
      bgra.copy(outBuf, y * outW * 4, srcStart, srcStart + outW * 4);
    }
  } else {
    // Center irregular/round icons into a tight square canvas preserving exact aspect ratio
    const side = Math.max(boxW, boxH);
    outW = side;
    outH = side;
    outBuf = Buffer.alloc(side * side * 4);
    const dstOffX = Math.floor((side - boxW) / 2);
    const dstOffY = Math.floor((side - boxH) / 2);
    for (let y = 0; y < boxH; y++) {
      const srcStart = ((bounds.minY + y) * width + bounds.minX) * 4;
      const dstStart = ((dstOffY + y) * side + dstOffX) * 4;
      bgra.copy(outBuf, dstStart, srcStart, srcStart + boxW * 4);
    }
  }

  let img = nativeImage.createFromBitmap(outBuf, { width: outW, height: outH });
  if (img.isEmpty()) return null;
  if (Math.max(outW, outH) > 128) {
    img = img.resize({ width: 128, height: 128, quality: 'best' });
  }
  return { dataUrl: img.toDataURL(), shape };
}

function processNativeImage(img: Electron.NativeImage): ResolvedAppIcon | null {
  if (!img || img.isEmpty()) return null;
  const sz = img.getSize();
  if (sz.width <= 0 || sz.height <= 0) return null;
  try {
    const bmp = img.toBitmap();
    const processed = processIconBgra(bmp, sz.width, sz.height);
    if (processed) return processed;
  } catch {
    // Fall back to direct PNG export below
  }
  const resized =
    Math.max(sz.width, sz.height) > 128
      ? img.resize({ width: 128, quality: 'best' })
      : img;
  return { dataUrl: resized.toDataURL(), shape: 'shaped' };
}

export function normalizeExeKey(exePath: string): string {
  return path.normalize(exePath).toLowerCase();
}

export async function getAppIconInfo(
  filePath: string,
  opts?: { hwnd?: string; appName?: string; iconIndex?: number }
): Promise<ResolvedAppIcon> {
  const fallbackLabel = opts?.appName || (filePath ? friendlyAppName(filePath) : 'A');
  if (!filePath) return createMonogramIcon(fallbackLabel);

  const iconIndex = opts?.iconIndex ?? 0;
  const cacheKey = `${normalizeExeKey(filePath)}#${iconIndex}`;
  const cached = iconCache.get(cacheKey);
  if (cached && (!cached.isFallback || !opts?.hwnd)) {
    return cached;
  }

  const pending = iconPending.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<ResolvedAppIcon> => {
    const ext = path.extname(filePath).toLowerCase();
    const isPeOrIco = ext === '.exe' || ext === '.dll' || ext === '.ico';

    try {
      // Tier 1: Direct Win32 128x128 high-res extraction from PE / ICO / DLL (sharpest, fixes generic white-box exe icons)
      if (process.platform === 'win32' && isPeOrIco && fs.existsSync(filePath)) {
        const hiRes = win32.extractHighResIconBitmap(filePath, 128, iconIndex);
        if (hiRes) {
          const processed = processIconBgra(hiRes.bgra, hiRes.width, hiRes.height);
          if (processed) {
            iconCache.set(cacheKey, processed);
            return processed;
          }
        }
      }

      // Tier 1b: Direct image decode for .png / .ico / .webp / .jpg icon files
      if (
        (ext === '.ico' || ext === '.png' || ext === '.webp' || ext === '.jpg' || ext === '.jpeg') &&
        fs.existsSync(filePath)
      ) {
        const direct = nativeImage.createFromPath(filePath);
        const processed = processNativeImage(direct);
        if (processed) {
          iconCache.set(cacheKey, processed);
          return processed;
        }
      }

      // Tier 2: Live running window HICON (WM_GETICON / GCLP_HICON) — exact icon Windows Taskbar displays
      if (process.platform === 'win32' && opts?.hwnd) {
        const winBmp = win32.extractWindowIconBitmap(opts.hwnd);
        if (winBmp) {
          const processed = processIconBgra(winBmp.bgra, winBmp.width, winBmp.height);
          if (processed) {
            iconCache.set(cacheKey, processed);
            return processed;
          }
        }
      }

      // Tier 3: Electron shell icon fallback (for folders, documents, .url, or non-PE targets)
      if (!isPeOrIco) {
        const img = await Promise.race([
          app.getFileIcon(filePath, { size: 'large' }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
        ]);
        if (img && !img.isEmpty()) {
          const processed = processNativeImage(img);
          if (processed) {
            iconCache.set(cacheKey, processed);
            return processed;
          }
        }
      }
    } catch {
      // Fall through to Tier 4
    }

    // Tier 4: Apple-style gradient squircle monogram (never shows legacy Windows blank white-box exe icon)
    const mono = createMonogramIcon(fallbackLabel);
    iconCache.set(cacheKey, mono);
    return mono;
  })().finally(() => {
    iconPending.delete(cacheKey);
  });

  iconPending.set(cacheKey, task);
  return task;
}

export async function getFileIconDataUrl(
  filePath: string,
  opts?: { hwnd?: string; appName?: string; iconIndex?: number }
): Promise<string> {
  const info = await getAppIconInfo(filePath, opts);
  return info.dataUrl;
}

export function discoverDefaultPinnedApps(): PinnedApp[] {
  const windir = process.env.WINDIR || 'C:\\Windows';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');

  const candidates: Array<{ id: string; name: string; paths: string[] }> = [
    {
      id: 'pin-explorer',
      name: '文件资源管理器',
      paths: [path.join(windir, 'explorer.exe')],
    },
    {
      id: 'pin-edge',
      name: 'Microsoft Edge',
      paths: [
        path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ],
    },
    {
      id: 'pin-chrome',
      name: 'Google Chrome',
      paths: [
        path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ],
    },
    {
      id: 'pin-vscode',
      name: 'VS Code',
      paths: [
        path.join(localAppData, 'Programs', 'Microsoft VS Code', 'Code.exe'),
        path.join(programFiles, 'Microsoft VS Code', 'Code.exe'),
      ],
    },
    {
      id: 'pin-terminal',
      name: '终端',
      paths: [
        path.join(localAppData, 'Microsoft', 'WindowsApps', 'wt.exe'),
        path.join(windir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ],
    },
    {
      id: 'pin-notepad',
      name: '记事本',
      paths: [path.join(windir, 'System32', 'notepad.exe')],
    },
  ];

  const found: PinnedApp[] = [];
  for (const cand of candidates) {
    const match = cand.paths.find((p) => fs.existsSync(p));
    if (match) {
      found.push({
        id: cand.id,
        name: cand.name,
        exePath: match,
      });
    }
  }
  return found;
}

export function resolveAppFilePath(inputPath: string): { name: string; exePath: string; args?: string } {
  const ext = path.extname(inputPath).toLowerCase();
  if (ext === '.lnk' && process.platform === 'win32') {
    try {
      const link = shell.readShortcutLink(inputPath);
      if (link.target && fs.existsSync(link.target)) {
        return {
          name: path.basename(inputPath, ext) || friendlyAppName(link.target),
          exePath: link.target,
          args: link.args || undefined,
        };
      }
    } catch {
      // Fallback to raw .lnk
    }
  }

  return {
    name: friendlyAppName(inputPath, path.basename(inputPath, ext)),
    exePath: inputPath,
  };
}

function exeAliasGroup(exePath: string): string {
  const base = path.basename(exePath).toLowerCase();
  if (base === 'wt.exe' || base === 'windowsterminal.exe') return 'windowsterminal.exe';
  if (base === 'notepad.exe') return 'notepad.exe';
  if (base === 'weixin.exe' || base === 'wechat.exe') return 'wechat.exe';
  return base;
}

export async function buildDockItems(
  pinnedApps: PinnedApp[],
  dockRightPinnedApps: PinnedApp[],
  runningWindows: RunningWindowInfo[],
  showUnpinnedRunning: boolean,
  customDockIcons: Record<string, string> = {},
  recentLimit: DockRecentLimit = 3,
  orderedUnpinnedKeys?: string[]
): Promise<DockItemView[]> {
  // Group running windows by normalized exePath
  const runningByExe = new Map<string, RunningWindowInfo[]>();
  for (const win of runningWindows) {
    const key = normalizeExeKey(win.exePath);
    const list = runningByExe.get(key) ?? [];
    list.push(win);
    runningByExe.set(key, list);
  }

  const items: DockItemView[] = [];
  const usedExeKeys = new Set<string>();

  const appendPinnedList = async (list: PinnedApp[], section: 'left' | 'right') => {
    for (const pinned of list) {
      const key = normalizeExeKey(pinned.exePath);
      const pinnedAlias = exeAliasGroup(pinned.exePath);
      const matching: RunningWindowInfo[] = [];

      for (const [runKey, wins] of runningByExe.entries()) {
        if (usedExeKeys.has(runKey)) continue;
        if (runKey === key || exeAliasGroup(runKey) === pinnedAlias) {
          usedExeKeys.add(runKey);
          matching.push(...wins);
        }
      }
      usedExeKeys.add(key);
      const customIcon = customDockIcons[key] || customDockIcons[pinnedAlias];
      const resolvedIcon = customIcon
        ? { dataUrl: customIcon, shape: 'full-squircle' as DockIconShape }
        : await getAppIconInfo(pinned.exePath, {
            hwnd: matching[0]?.hwnd,
            appName: pinned.name,
          });

      items.push({
        key,
        name: pinned.name,
        exePath: pinned.exePath,
        args: pinned.args,
        pinned: true,
        section,
        pinnedId: pinned.id,
        runningWindows: matching,
        isForeground: matching.some((w) => w.isForeground),
        iconDataUrl: resolvedIcon.dataUrl,
        iconShape: resolvedIcon.shape,
        hasCustomIcon: Boolean(customIcon),
      });
    }
  };

  await appendPinnedList(pinnedApps, 'left');
  await appendPinnedList(dockRightPinnedApps, 'right');

  if (showUnpinnedRunning) {
    const unpinnedKeys: string[] = [];
    for (const key of runningByExe.keys()) {
      if (!usedExeKeys.has(key)) unpinnedKeys.push(key);
    }

    // Apply stable MRU slot ordering from OverlayManager when available
    let selectedKeys = unpinnedKeys;
    if (orderedUnpinnedKeys && orderedUnpinnedKeys.length > 0) {
      const available = new Set(unpinnedKeys);
      const ordered: string[] = [];
      for (const k of orderedUnpinnedKeys) {
        if (available.has(k)) {
          ordered.push(k);
          available.delete(k);
        }
      }
      for (const k of available) ordered.push(k);
      selectedKeys = ordered;
    }

    if (recentLimit > 0 && selectedKeys.length > recentLimit) {
      selectedKeys = selectedKeys.slice(0, recentLimit);
    }

    for (const key of selectedKeys) {
      const wins = runningByExe.get(key);
      if (!wins || wins.length === 0) continue;
      const primary = wins[0];
      const alias = exeAliasGroup(primary.exePath);
      const customIcon = customDockIcons[key] || customDockIcons[alias];
      const resolvedIcon = customIcon
        ? { dataUrl: customIcon, shape: 'full-squircle' as DockIconShape }
        : await getAppIconInfo(primary.exePath, {
            hwnd: primary.hwnd,
            appName: primary.appName,
          });
      items.push({
        key,
        name: primary.appName,
        exePath: primary.exePath,
        pinned: false,
        section: 'recent',
        runningWindows: wins,
        isForeground: wins.some((w) => w.isForeground),
        iconDataUrl: resolvedIcon.dataUrl,
        iconShape: resolvedIcon.shape,
        hasCustomIcon: Boolean(customIcon),
      });
    }
  }

  return items;
}

export async function launchExternalApp(targetPath: string, args?: string): Promise<void> {
  if (!targetPath) return;
  const ext = path.extname(targetPath).toLowerCase();
  try {
    if (ext === '.exe' && args) {
      const child = spawn(targetPath, [args], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      return;
    }
    const err = await shell.openPath(targetPath);
    if (err && ext === '.exe') {
      const child = spawn(targetPath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    }
  } catch (e) {
    console.error('[AppsService] Failed to launch:', targetPath, e);
  }
}

export function openWindowsRecycleBin(): void {
  if (process.platform !== 'win32') return;
  const child = spawn('explorer.exe', ['shell:RecycleBinFolder'], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

export async function listBackgroundTasks(): Promise<BackgroundTaskItem[]> {
  const procs = win32.listBackgroundProcesses();
  const tasks = await Promise.all(
    procs.map(async (p): Promise<BackgroundTaskItem> => {
      const icon = await getAppIconInfo(p.exePath, {
        hwnd: p.primaryHwnd ?? undefined,
        appName: p.name,
      });
      return {
        key: normalizeExeKey(p.exePath),
        name: p.name,
        exePath: p.exePath,
        pids: p.pids,
        processCount: p.pids.length,
        memoryMb: p.memoryMb,
        hasVisibleWindow: p.hasVisibleWindow,
        primaryHwnd: p.primaryHwnd,
        windowTitle: p.windowTitle,
        iconDataUrl: icon.dataUrl,
        iconShape: icon.shape,
      };
    })
  );
  return tasks;
}

export async function quitBackgroundTask(exePath: string, force = false): Promise<boolean> {
  if (!exePath) return false;
  const targetKey = normalizeExeKey(exePath);
  const procs = win32.listBackgroundProcesses();
  const match = procs.find((p) => normalizeExeKey(p.exePath) === targetKey);
  if (!match) return false;

  if (!force && match.hasVisibleWindow && match.allHwnds.length > 0) {
    let closedAny = false;
    for (const hwnd of match.allHwnds) {
      if (win32.closeWindow(hwnd)) closedAny = true;
    }
    return closedAny;
  }

  let terminatedAny = false;
  for (const pid of match.pids) {
    if (win32.terminateProcessSafe(pid)) terminatedAny = true;
  }
  return terminatedAny;
}

export async function focusBackgroundTask(exePath: string): Promise<boolean> {
  if (!exePath) return false;
  const targetKey = normalizeExeKey(exePath);
  const procs = win32.listBackgroundProcesses();
  const match = procs.find((p) => normalizeExeKey(p.exePath) === targetKey);
  if (!match) return false;
  if (match.primaryHwnd) {
    return win32.focusWindow(match.primaryHwnd);
  }
  // Tray-only single-instance apps usually restore their main window when re-invoked
  await launchExternalApp(match.exePath);
  return true;
}

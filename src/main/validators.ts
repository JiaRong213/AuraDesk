import { createDefaultConfig } from '../shared/defaults';
import type {
  AccentId,
  BeautifierConfig,
  DockGlassStyle,
  DockIconStyle,
  DockRecentLimit,
  DockSize,
  MediaAction,
  PinnedApp,
  ThemeMode,
  TopbarTextMode,
  TopbarTrayFilterMode,
  WidgetBarClockStyle,
  WidgetBarPosition,
  WindowSnapMode,
} from '../shared/types';

const VALID_THEMES: readonly ThemeMode[] = ['light', 'dark'];
const VALID_ACCENTS: readonly AccentId[] = ['blue', 'violet', 'emerald', 'amber'];
const VALID_DOCK_SIZES: readonly DockSize[] = ['small', 'medium', 'large'];
const VALID_ICON_STYLES: readonly DockIconStyle[] = ['glass-plate', 'floating'];
const VALID_GLASS_STYLES: readonly DockGlassStyle[] = ['crystal-drop', 'frosted-blur'];
const VALID_RECENT_LIMITS: readonly DockRecentLimit[] = [3, 5, 0];
const VALID_TOPBAR_TEXT_MODES: readonly TopbarTextMode[] = ['auto', 'light', 'dark'];
const VALID_TRAY_FILTER_MODES: readonly TopbarTrayFilterMode[] = [
  'all-except-hidden',
  'only-selected',
];
const VALID_WIDGET_POSITIONS: readonly WidgetBarPosition[] = ['left', 'right'];
const VALID_WIDGET_CLOCK_STYLES: readonly WidgetBarClockStyle[] = ['analog', 'digital'];
const VALID_SNAP_MODES: readonly WindowSnapMode[] = [
  'left',
  'right',
  'center',
  'maximize',
  'minimize',
];
const VALID_MEDIA_ACTIONS: readonly MediaAction[] = ['prev', 'playPause', 'next'];

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sanitizePinnedApps(raw: unknown, fallback: PinnedApp[]): PinnedApp[] {
  if (!Array.isArray(raw)) return fallback;
  const out: PinnedApp[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id.trim() || item.id.length > 80) continue;
    if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 100) continue;
    if (typeof item.exePath !== 'string' || !item.exePath.trim() || item.exePath.length > 500) continue;
    const key = item.exePath.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: item.id.trim(),
      name: item.name.trim(),
      exePath: item.exePath.trim(),
      args: typeof item.args === 'string' && item.args.length <= 500 ? item.args : undefined,
    });
    if (out.length >= 24) break;
  }
  return out;
}

function sanitizeCustomIcon(raw: unknown, fallback: string | null): string | null {
  if (raw === null) return null;
  if (typeof raw !== 'string') return fallback;
  if (raw.length > 350_000) return fallback;
  if (
    raw.startsWith('data:image/png;base64,') ||
    raw.startsWith('data:image/svg+xml') ||
    raw.startsWith('data:image/webp;base64,') ||
    raw.startsWith('data:image/jpeg;base64,')
  ) {
    return raw;
  }
  return fallback;
}

function sanitizeCustomDockIcons(
  raw: unknown,
  fallback: Record<string, string>
): Record<string, string> {
  if (!isRecord(raw)) return { ...fallback };
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 64) break;
    const key = k.trim().toLowerCase();
    if (!key || key.length > 500) continue;
    const clean = sanitizeCustomIcon(v, null);
    if (clean) {
      out[key] = clean;
      count++;
    }
  }
  return out;
}

function sanitizeStringKeyList(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const norm = item.trim().toLowerCase();
    if (!norm || norm.length > 500 || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= 120) break;
  }
  return out;
}

export function sanitizeConfig(raw: unknown, base?: BeautifierConfig): BeautifierConfig {
  const defaults = base ?? createDefaultConfig();
  if (!isRecord(raw)) return { ...defaults };

  return {
    theme: VALID_THEMES.includes(raw.theme as ThemeMode) ? (raw.theme as ThemeMode) : defaults.theme,
    accent: VALID_ACCENTS.includes(raw.accent as AccentId) ? (raw.accent as AccentId) : defaults.accent,
    glassOpacity:
      typeof raw.glassOpacity === 'number' && Number.isFinite(raw.glassOpacity)
        ? Number(clamp(raw.glassOpacity, 0.25, 0.92).toFixed(2))
        : defaults.glassOpacity,
    reduceMotion: typeof raw.reduceMotion === 'boolean' ? raw.reduceMotion : defaults.reduceMotion,
    showTopBar: typeof raw.showTopBar === 'boolean' ? raw.showTopBar : defaults.showTopBar,
    topbarReserveSpace:
      typeof raw.topbarReserveSpace === 'boolean'
        ? raw.topbarReserveSpace
        : defaults.topbarReserveSpace,
    topbarAutoHide:
      typeof raw.topbarAutoHide === 'boolean' ? raw.topbarAutoHide : defaults.topbarAutoHide,
    topbarTransparent:
      typeof raw.topbarTransparent === 'boolean'
        ? raw.topbarTransparent
        : defaults.topbarTransparent,
    topbarTextMode: VALID_TOPBAR_TEXT_MODES.includes(raw.topbarTextMode as TopbarTextMode)
      ? (raw.topbarTextMode as TopbarTextMode)
      : defaults.topbarTextMode,
    topbarCustomIconDataUrl:
      raw.topbarCustomIconDataUrl !== undefined
        ? sanitizeCustomIcon(raw.topbarCustomIconDataUrl, defaults.topbarCustomIconDataUrl)
        : defaults.topbarCustomIconDataUrl,
    showBatteryPercent:
      typeof raw.showBatteryPercent === 'boolean'
        ? raw.showBatteryPercent
        : defaults.showBatteryPercent,
    topbarTrayEnabled:
      typeof raw.topbarTrayEnabled === 'boolean'
        ? raw.topbarTrayEnabled
        : defaults.topbarTrayEnabled,
    topbarTrayFilterMode: VALID_TRAY_FILTER_MODES.includes(
      raw.topbarTrayFilterMode as TopbarTrayFilterMode
    )
      ? (raw.topbarTrayFilterMode as TopbarTrayFilterMode)
      : defaults.topbarTrayFilterMode,
    topbarTrayHiddenApps:
      raw.topbarTrayHiddenApps !== undefined
        ? sanitizeStringKeyList(raw.topbarTrayHiddenApps, defaults.topbarTrayHiddenApps)
        : [...defaults.topbarTrayHiddenApps],
    topbarTraySelectedApps:
      raw.topbarTraySelectedApps !== undefined
        ? sanitizeStringKeyList(raw.topbarTraySelectedApps, defaults.topbarTraySelectedApps)
        : [...defaults.topbarTraySelectedApps],
    topbarTrayMaxIcons:
      typeof raw.topbarTrayMaxIcons === 'number' && Number.isFinite(raw.topbarTrayMaxIcons)
        ? Math.round(clamp(raw.topbarTrayMaxIcons, 3, 14))
        : defaults.topbarTrayMaxIcons,
    showDock: typeof raw.showDock === 'boolean' ? raw.showDock : defaults.showDock,
    dockSize: VALID_DOCK_SIZES.includes(raw.dockSize as DockSize)
      ? (raw.dockSize as DockSize)
      : defaults.dockSize,
    dockIconStyle: VALID_ICON_STYLES.includes(raw.dockIconStyle as DockIconStyle)
      ? (raw.dockIconStyle as DockIconStyle)
      : defaults.dockIconStyle,
    dockGlassStyle: VALID_GLASS_STYLES.includes(raw.dockGlassStyle as DockGlassStyle)
      ? (raw.dockGlassStyle as DockGlassStyle)
      : defaults.dockGlassStyle,
    dockLiquidRefraction:
      typeof raw.dockLiquidRefraction === 'number' && Number.isFinite(raw.dockLiquidRefraction)
        ? Number(clamp(raw.dockLiquidRefraction, 0, 1).toFixed(2))
        : defaults.dockLiquidRefraction,
    dockScreenshotCompat:
      typeof raw.dockScreenshotCompat === 'boolean'
        ? raw.dockScreenshotCompat
        : defaults.dockScreenshotCompat,
    dockMagnification:
      typeof raw.dockMagnification === 'boolean'
        ? raw.dockMagnification
        : defaults.dockMagnification,
    dockShowUnpinnedRunning:
      typeof raw.dockShowUnpinnedRunning === 'boolean'
        ? raw.dockShowUnpinnedRunning
        : defaults.dockShowUnpinnedRunning,
    dockRecentLimit: VALID_RECENT_LIMITS.includes(raw.dockRecentLimit as DockRecentLimit)
      ? (raw.dockRecentLimit as DockRecentLimit)
      : defaults.dockRecentLimit,
    dockAutoHide: typeof raw.dockAutoHide === 'boolean' ? raw.dockAutoHide : defaults.dockAutoHide,
    dockFolderPath:
      typeof raw.dockFolderPath === 'string' && raw.dockFolderPath.length <= 500
        ? raw.dockFolderPath.trim()
        : defaults.dockFolderPath,
    showStartMenuInDock:
      typeof raw.showStartMenuInDock === 'boolean'
        ? raw.showStartMenuInDock
        : defaults.showStartMenuInDock,
    showDesktopDrawerInDock:
      typeof raw.showDesktopDrawerInDock === 'boolean'
        ? raw.showDesktopDrawerInDock
        : defaults.showDesktopDrawerInDock,
    showFolderStackInDock:
      typeof raw.showFolderStackInDock === 'boolean'
        ? raw.showFolderStackInDock
        : defaults.showFolderStackInDock,
    showWinSettingsInDock:
      typeof raw.showWinSettingsInDock === 'boolean'
        ? raw.showWinSettingsInDock
        : defaults.showWinSettingsInDock,
    showConsoleInDock:
      typeof raw.showConsoleInDock === 'boolean'
        ? raw.showConsoleInDock
        : defaults.showConsoleInDock,
    showTrashInDock:
      typeof raw.showTrashInDock === 'boolean' ? raw.showTrashInDock : defaults.showTrashInDock,
    customDockIcons:
      raw.customDockIcons !== undefined
        ? sanitizeCustomDockIcons(raw.customDockIcons, defaults.customDockIcons)
        : { ...defaults.customDockIcons },
    hideWindowsTaskbar:
      typeof raw.hideWindowsTaskbar === 'boolean'
        ? raw.hideWindowsTaskbar
        : defaults.hideWindowsTaskbar,
    autoHideInFullscreen:
      typeof raw.autoHideInFullscreen === 'boolean'
        ? raw.autoHideInFullscreen
        : defaults.autoHideInFullscreen,
    gameMode: typeof raw.gameMode === 'boolean' ? raw.gameMode : defaults.gameMode,
    launchAtLogin:
      typeof raw.launchAtLogin === 'boolean' ? raw.launchAtLogin : defaults.launchAtLogin,
    stickyNoteText:
      typeof raw.stickyNoteText === 'string'
        ? raw.stickyNoteText.slice(0, 12_000)
        : defaults.stickyNoteText,
    pinnedApps:
      raw.pinnedApps !== undefined
        ? sanitizePinnedApps(raw.pinnedApps, defaults.pinnedApps)
        : defaults.pinnedApps,
    dockRightPinnedApps:
      raw.dockRightPinnedApps !== undefined
        ? sanitizePinnedApps(raw.dockRightPinnedApps, defaults.dockRightPinnedApps)
        : defaults.dockRightPinnedApps,
    showWidgetBar:
      typeof raw.showWidgetBar === 'boolean' ? raw.showWidgetBar : defaults.showWidgetBar,
    widgetBarPosition: VALID_WIDGET_POSITIONS.includes(raw.widgetBarPosition as WidgetBarPosition)
      ? (raw.widgetBarPosition as WidgetBarPosition)
      : defaults.widgetBarPosition,
    widgetBarAlwaysOnTop:
      typeof raw.widgetBarAlwaysOnTop === 'boolean'
        ? raw.widgetBarAlwaysOnTop
        : defaults.widgetBarAlwaysOnTop,
    widgetBarShowClock:
      typeof raw.widgetBarShowClock === 'boolean'
        ? raw.widgetBarShowClock
        : defaults.widgetBarShowClock,
    widgetBarClockStyle: VALID_WIDGET_CLOCK_STYLES.includes(
      raw.widgetBarClockStyle as WidgetBarClockStyle
    )
      ? (raw.widgetBarClockStyle as WidgetBarClockStyle)
      : defaults.widgetBarClockStyle,
    widgetBarShowAppShelf:
      typeof raw.widgetBarShowAppShelf === 'boolean'
        ? raw.widgetBarShowAppShelf
        : defaults.widgetBarShowAppShelf,
  };
}

export function isValidSnapMode(val: unknown): val is WindowSnapMode {
  return typeof val === 'string' && VALID_SNAP_MODES.includes(val as WindowSnapMode);
}

export function isValidMediaAction(val: unknown): val is MediaAction {
  return typeof val === 'string' && VALID_MEDIA_ACTIONS.includes(val as MediaAction);
}

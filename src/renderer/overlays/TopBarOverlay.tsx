import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialTelemetry, createInitialWallpaperSample } from '@shared/defaults';
import type { BackgroundTaskItem, SystemTelemetry, WallpaperSample } from '@shared/types';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import { BrandLogo } from '../icons/BrandLogo';
import {
  MacBackgroundTrayIcon,
  MacBatteryIcon,
  MacControlCenterIcon,
  MacSpotlightIcon,
  MacWifiIcon,
} from '../icons/MacStatusIcons';
import styles from './TopBarOverlay.module.css';

type OpenMenu = 'brand' | 'file' | 'view' | 'window' | 'help' | null;

function formatNativeMacClock(date: Date): string {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const wd = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(date);
  const tm = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${m}月${d}日 ${wd} ${tm}`;
}

function getInitialPadTop(): number {
  const raw = new URLSearchParams(window.location.search).get('padTop');
  const n = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(n) && n > 0 && n <= 120 ? n : 0;
}

export function TopBarOverlay() {
  const { config, updateConfig } = useBeautifierConfig();
  const [padTop] = useState(() => getInitialPadTop());
  const [telemetry, setTelemetry] = useState<SystemTelemetry>(() => createInitialTelemetry());
  const [wpSample, setWpSample] = useState<WallpaperSample>(() => createInitialWallpaperSample());
  const [bgTasks, setBgTasks] = useState<BackgroundTaskItem[]>([]);
  const [clock, setClock] = useState(() => formatNativeMacClock(new Date()));
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [openTrayKey, setOpenTrayKey] = useState<string | null>(null);
  const [busyTrayKey, setBusyTrayKey] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(true);
  const interactiveRef = useRef(false);
  const inZoneRef = useRef(false);
  const autoHideTimerRef = useRef<number | null>(null);

  const anyDropdownOpen = openMenu !== null || openTrayKey !== null;

  const clearAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const setInteractive = useCallback((interactive: boolean) => {
    if (interactiveRef.current === interactive) return;
    interactiveRef.current = interactive;
    window.desktopApi?.overlay.setIgnoreMouse(!interactive);
  }, []);

  useEffect(() => {
    setRevealed(!config.topbarAutoHide);
  }, [config.topbarAutoHide]);

  useEffect(() => {
    return () => clearAutoHideTimer();
  }, [clearAutoHideTimer]);

  useEffect(() => {
    const api = window.desktopApi;
    if (!api) return;
    void api.system.getTelemetry().then(setTelemetry);
    void api.system.getWallpaperSample().then(setWpSample);
    void api.system.listBackgroundTasks().then(setBgTasks).catch(() => {});
    const u1 = api.system.onTelemetryChange(setTelemetry);
    const u2 = api.system.onWallpaperSampleChange(setWpSample);
    const u3 = api.system.onBackgroundTasksChange(setBgTasks);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setClock(formatNativeMacClock(new Date())), 15_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    window.desktopApi?.overlay.expandTopbar(anyDropdownOpen);
    if (anyDropdownOpen) {
      clearAutoHideTimer();
      setRevealed(true);
      interactiveRef.current = true;
    } else if (inZoneRef.current) {
      interactiveRef.current = true;
      window.desktopApi?.overlay.setIgnoreMouse(false);
    } else {
      interactiveRef.current = false;
      window.desktopApi?.overlay.setIgnoreMouse(true);
    }
  }, [anyDropdownOpen, clearAutoHideTimer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && anyDropdownOpen) {
        setOpenMenu(null);
        setOpenTrayKey(null);
      }
    };
    const onBlur = () => {
      setOpenMenu(null);
      setOpenTrayKey(null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [anyDropdownOpen]);

  const closeAllMenus = () => {
    setOpenMenu(null);
    setOpenTrayKey(null);
  };

  const closeAnd = (fn: () => void) => {
    closeAllMenus();
    fn();
  };

  const visibleTrayTasks = useMemo(() => {
    if (!config.topbarTrayEnabled) return [];
    if (config.topbarTrayFilterMode === 'only-selected') {
      const selected = new Set(config.topbarTraySelectedApps.map((k) => k.toLowerCase()));
      return bgTasks.filter((t) => selected.has(t.key.toLowerCase()));
    }
    const hidden = new Set(config.topbarTrayHiddenApps.map((k) => k.toLowerCase()));
    return bgTasks.filter((t) => !hidden.has(t.key.toLowerCase()));
  }, [
    bgTasks,
    config.topbarTrayEnabled,
    config.topbarTrayFilterMode,
    config.topbarTrayHiddenApps,
    config.topbarTraySelectedApps,
  ]);

  const maxTray = Math.max(3, Math.min(14, config.topbarTrayMaxIcons || 8));
  const shownTrayTasks = useMemo(
    () => visibleTrayTasks.slice(0, maxTray),
    [visibleTrayTasks, maxTray]
  );
  const overflowTrayCount = Math.max(0, visibleTrayTasks.length - shownTrayTasks.length);

  const handleHideFromTopbar = (taskKey: string) => {
    const norm = taskKey.toLowerCase();
    closeAllMenus();
    if (config.topbarTrayFilterMode === 'only-selected') {
      const next = config.topbarTraySelectedApps.filter((k) => k.toLowerCase() !== norm);
      void updateConfig({ topbarTraySelectedApps: next });
    } else {
      const next = config.topbarTrayHiddenApps.includes(norm)
        ? config.topbarTrayHiddenApps
        : [...config.topbarTrayHiddenApps, norm];
      void updateConfig({ topbarTrayHiddenApps: next });
    }
  };

  const handleQuitTrayApp = async (task: BackgroundTaskItem, force: boolean) => {
    const api = window.desktopApi;
    if (!api || busyTrayKey) return;
    setBusyTrayKey(task.key);
    closeAllMenus();
    try {
      const res = await api.system.quitBackgroundTask(task.exePath, force);
      setBgTasks(res.tasks);
    } finally {
      setBusyTrayKey(null);
    }
  };

  const enterInteractiveZone = () => {
    clearAutoHideTimer();
    inZoneRef.current = true;
    if (config.topbarAutoHide) setRevealed(true);
    setInteractive(true);
  };

  const leaveInteractiveZone = () => {
    inZoneRef.current = false;
    if (!anyDropdownOpen) {
      setInteractive(false);
      if (config.topbarAutoHide) {
        clearAutoHideTimer();
        autoHideTimerRef.current = window.setTimeout(() => {
          if (!inZoneRef.current && !anyDropdownOpen) {
            setRevealed(false);
          }
        }, 280);
      }
    }
  };

  // Determine transparent-mode ink color (manual override for dynamic wallpapers or auto wallpaper luminance)
  const transparentInkClass = config.topbarTransparent
    ? config.topbarTextMode === 'light'
      ? styles.barTransparentOnDark
      : config.topbarTextMode === 'dark'
        ? styles.barTransparentOnLight
        : wpSample.topbarLuminance === 'dark'
          ? styles.barTransparentOnDark
          : styles.barTransparentOnLight
    : styles.barGlass;

  return (
    <div
      className={styles.root}
      style={padTop > 0 ? { paddingTop: `${padTop}px` } : undefined}
      onClick={() => anyDropdownOpen && closeAllMenus()}
    >
      {config.topbarAutoHide && !revealed && (
        <div
          className={styles.autoHideSensor}
          style={{ top: `${padTop}px` }}
          onMouseEnter={enterInteractiveZone}
          aria-hidden="true"
        />
      )}
      <header
        className={`${styles.bar} ${transparentInkClass} ${
          config.topbarAutoHide && !revealed ? styles.barHidden : ''
        }`}
        role="menubar"
        aria-label="顶部菜单栏"
      >
        {!config.topbarTransparent && (
          <div className={styles.barGlassLayer} aria-hidden="true">
            {!config.reduceMotion && wpSample.topbarBackdropDataUrl && (
              <img
                src={wpSample.topbarBackdropDataUrl}
                alt=""
                className={styles.barWallpaperBlur}
                draggable={false}
              />
            )}
            <div className={styles.barGlassTint} />
          </div>
        )}
        {/* Left: System Icon + Active App Name + Native macOS Menu Strip (Interactive Zone; Center Stays Click-Through!) */}
        <div
          className={styles.left}
          onMouseEnter={enterInteractiveZone}
          onMouseMove={() => {
            inZoneRef.current = true;
            if (!anyDropdownOpen) setInteractive(true);
          }}
          onMouseLeave={leaveInteractiveZone}
        >
          <div className={styles.menuSlot}>
            <button
              type="button"
              role="menuitem"
              aria-label="系统菜单"
              aria-expanded={openMenu === 'brand'}
              className={`${styles.trigger} ${styles.brandBtn} ${
                openMenu === 'brand' ? styles.triggerOpen : ''
              }`}
              onClick={(e) => {
                e.stopPropagation();
                setOpenTrayKey(null);
                setOpenMenu(openMenu === 'brand' ? null : 'brand');
              }}
              onMouseEnter={() => openMenu && setOpenMenu('brand')}
            >
              {config.topbarCustomIconDataUrl ? (
                <img
                  src={config.topbarCustomIconDataUrl}
                  alt=""
                  className={styles.customBrandImg}
                  draggable={false}
                />
              ) : (
                <BrandLogo width={14.5} height={14.5} />
              )}
            </button>

            {openMenu === 'brand' && (
              <div className={styles.dropdown} role="menu" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.overlay.openSettings('about'))}
                >
                  <span>关于本机（AuraDesk）</span>
                </button>
                <div className={styles.sep} />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.overlay.openSettings('appearance'))
                  }
                >
                  <span>AuraDesk 控制台…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.system.openWinSettings('home'))
                  }
                >
                  <span>Windows 系统设置…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.config.pickBrandIcon())}
                >
                  <span>自定义左上角图标…</span>
                </button>
                <div className={styles.sep} />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.overlay.toggleBackgroundTasks())
                  }
                >
                  <span>后台任务管理…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.system.openTaskManager())}
                >
                  <span>强制退出（任务管理器）…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.system.lockScreen())}
                >
                  <span>锁定屏幕</span>
                </button>
                <div className={styles.sep} />
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.dropItem} ${styles.dropDanger}`}
                  onClick={() => closeAnd(() => void window.desktopApi?.app.quit())}
                >
                  <span>退出 AuraDesk</span>
                </button>
              </div>
            )}
          </div>

          <span
            className={styles.activeApp}
            title={telemetry.activeWindowTitle || telemetry.activeAppName}
            data-testid="topbar-active-app"
          >
            {telemetry.activeAppName || '桌面'}
          </span>

          {/* 文件 */}
          <div className={styles.menuSlot}>
            <button
              type="button"
              role="menuitem"
              aria-expanded={openMenu === 'file'}
              className={`${styles.trigger} ${openMenu === 'file' ? styles.triggerOpen : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpenTrayKey(null);
                setOpenMenu(openMenu === 'file' ? null : 'file');
              }}
              onMouseEnter={() => openMenu && setOpenMenu('file')}
            >
              文件
            </button>
            {openMenu === 'file' && (
              <div className={styles.dropdown} role="menu" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.system.toggleSystemSearch())
                  }
                >
                  <span>Windows 系统搜索</span>
                  <span className={styles.shortcut}>Win+S</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.stack.openFolder())}
                >
                  <span>打开快捷文件夹</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.dock.pickAppDialog())}
                >
                  <span>固定本机应用到程序坞…</span>
                </button>
              </div>
            )}
          </div>

          {/* 视图 */}
          <div className={styles.menuSlot}>
            <button
              type="button"
              role="menuitem"
              aria-expanded={openMenu === 'view'}
              className={`${styles.trigger} ${openMenu === 'view' ? styles.triggerOpen : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpenTrayKey(null);
                setOpenMenu(openMenu === 'view' ? null : 'view');
              }}
              onMouseEnter={() => openMenu && setOpenMenu('view')}
            >
              视图
            </button>
            {openMenu === 'view' && (
              <div className={styles.dropdown} role="menu" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ theme: config.theme === 'light' ? 'dark' : 'light' })
                    )
                  }
                >
                  <span>{config.theme === 'light' ? '切换为深色液态玻璃' : '切换为浅色液态玻璃'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ topbarTransparent: !config.topbarTransparent })
                    )
                  }
                >
                  <span>{config.topbarTransparent ? '切换为浅白液态玻璃顶栏' : '切换为全透明无底框顶栏'}</span>
                </button>
                {config.topbarTransparent && (
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.dropItem}
                    onClick={() =>
                      closeAnd(() =>
                        void updateConfig({
                          topbarTextMode:
                            config.topbarTextMode === 'auto'
                              ? 'light'
                              : config.topbarTextMode === 'light'
                                ? 'dark'
                                : 'auto',
                        })
                      )
                    }
                  >
                    <span>
                      全透明顶栏文字：
                      {config.topbarTextMode === 'auto'
                        ? '自动'
                        : config.topbarTextMode === 'light'
                          ? '浅白字'
                          : '深黑字'}
                    </span>
                  </button>
                )}
                <div className={styles.sep} />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({
                        topbarReserveSpace: !config.topbarReserveSpace,
                      })
                    )
                  }
                >
                  <span>
                    {config.topbarReserveSpace
                      ? '关闭顶栏工作区防遮挡'
                      : '开启顶栏防遮挡（预留工作区）'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ topbarAutoHide: !config.topbarAutoHide })
                    )
                  }
                >
                  <span>{config.topbarAutoHide ? '取消顶栏自动隐藏' : '开启顶栏自动隐藏'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ showWidgetBar: !config.showWidgetBar })
                    )
                  }
                >
                  <span>{config.showWidgetBar ? '隐藏桌面小组件栏' : '显示桌面小组件栏'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ gameMode: !config.gameMode })
                    )
                  }
                >
                  <span>{config.gameMode ? '退出游戏模式（恢复顶栏）' : '开启游戏模式（暂停顶栏工作区）'}</span>
                  <span className={styles.shortcut}>Ctrl+Alt+G</span>
                </button>
                <div className={styles.sep} />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({
                        dockGlassStyle:
                          config.dockGlassStyle === 'crystal-drop'
                            ? 'frosted-blur'
                            : 'crystal-drop',
                      })
                    )
                  }
                >
                  <span>
                    {config.dockGlassStyle === 'crystal-drop'
                      ? 'Dock 切换为模糊玻璃样式'
                      : 'Dock 切换为超清透水滴晶透'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({
                        dockIconStyle:
                          config.dockIconStyle === 'glass-plate' ? 'floating' : 'glass-plate',
                      })
                    )
                  }
                >
                  <span>
                    {config.dockIconStyle === 'glass-plate'
                      ? 'Dock 图标切换为原图悬浮'
                      : 'Dock 图标切换为智能超椭圆底板'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ dockScreenshotCompat: !config.dockScreenshotCompat })
                    )
                  }
                >
                  <span>
                    {config.dockScreenshotCompat
                      ? 'Dock 切换为 WebGL2 真光学折射'
                      : 'Dock 切换为截屏兼容模式'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() =>
                      void updateConfig({ hideWindowsTaskbar: !config.hideWindowsTaskbar })
                    )
                  }
                >
                  <span>
                    {config.hideWindowsTaskbar ? '恢复 Windows 原生任务栏' : '隐藏 Windows 原生任务栏'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* 窗口 */}
          <div className={styles.menuSlot}>
            <button
              type="button"
              role="menuitem"
              aria-expanded={openMenu === 'window'}
              className={`${styles.trigger} ${openMenu === 'window' ? styles.triggerOpen : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpenTrayKey(null);
                setOpenMenu(openMenu === 'window' ? null : 'window');
              }}
              onMouseEnter={() => openMenu && setOpenMenu('window')}
            >
              窗口
            </button>
            {openMenu === 'window' && (
              <div className={styles.dropdown} role="menu" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.system.snapActive('left'))}
                >
                  <span>将当前窗口移至左半屏</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.system.snapActive('right'))}
                >
                  <span>将当前窗口移至右半屏</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.system.snapActive('center'))}
                >
                  <span>居中当前窗口</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.system.snapActive('maximize'))
                  }
                >
                  <span>填充屏幕（最大化）</span>
                </button>
                <div className={styles.sep} />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.system.snapActive('minimize'))
                  }
                >
                  <span>最小化当前窗口</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.system.showDesktop())}
                >
                  <span>显示桌面</span>
                  <span className={styles.shortcut}>Win+D</span>
                </button>
              </div>
            )}
          </div>

          {/* 帮助 */}
          <div className={styles.menuSlot}>
            <button
              type="button"
              role="menuitem"
              aria-expanded={openMenu === 'help'}
              className={`${styles.trigger} ${openMenu === 'help' ? styles.triggerOpen : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setOpenTrayKey(null);
                setOpenMenu(openMenu === 'help' ? null : 'help');
              }}
              onMouseEnter={() => openMenu && setOpenMenu('help')}
            >
              帮助
            </button>
            {openMenu === 'help' && (
              <div className={styles.dropdown} role="menu" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() =>
                    closeAnd(() => void window.desktopApi?.overlay.openSettings('appearance'))
                  }
                >
                  <span>打开 AuraDesk 控制台</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropItem}
                  onClick={() => closeAnd(() => void window.desktopApi?.overlay.openSettings('about'))}
                >
                  <span>关于 AuraDesk v3.0</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Running App Tray Strip + Native macOS Status Strip (Interactive Zone) */}
        <div
          className={styles.right}
          onMouseEnter={enterInteractiveZone}
          onMouseMove={() => {
            inZoneRef.current = true;
            if (!anyDropdownOpen) setInteractive(true);
          }}
          onMouseLeave={leaveInteractiveZone}
        >
          {config.topbarTrayEnabled && shownTrayTasks.length > 0 && (
            <div className={styles.trayStrip} data-testid="topbar-tray-strip">
              {shownTrayTasks.map((task) => {
                const isOpen = openTrayKey === task.key;
                return (
                  <div key={task.key} className={styles.menuSlot}>
                    <button
                      type="button"
                      className={`${styles.trayAppBtn} ${isOpen ? styles.triggerOpen : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenu(null);
                        setOpenTrayKey(isOpen ? null : task.key);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOpenMenu(null);
                        setOpenTrayKey(task.key);
                      }}
                      aria-label={`${task.name}（${task.hasVisibleWindow ? '运行中' : '后台常驻'}，点击管理或关闭）`}
                      title={`${task.name} · ${task.hasVisibleWindow ? '运行中' : '后台常驻'}（点击管理/关闭）`}
                      data-testid={`topbar-tray-app-${task.name}`}
                    >
                      <img
                        src={task.iconDataUrl}
                        alt=""
                        className={styles.trayAppIcon}
                        draggable={false}
                      />
                      {!task.hasVisibleWindow && <span className={styles.trayBgDot} aria-hidden="true" />}
                    </button>

                    {isOpen && (
                      <div
                        className={`${styles.dropdown} ${styles.dropdownRight}`}
                        role="menu"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className={styles.trayMenuHead}>
                          <img
                            src={task.iconDataUrl}
                            alt=""
                            className={styles.trayMenuIcon}
                            draggable={false}
                          />
                          <div className={styles.trayMenuMeta}>
                            <span className={styles.trayMenuTitle}>{task.name}</span>
                            <span className={styles.trayMenuSub}>
                              {task.hasVisibleWindow ? '窗口运行中' : '后台常驻'} · {task.memoryMb} MB
                            </span>
                          </div>
                        </div>
                        <div className={styles.sep} />
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.dropItem}
                          onClick={() =>
                            closeAnd(() => void window.desktopApi?.system.focusBackgroundTask(task.exePath))
                          }
                        >
                          <span>{task.hasVisibleWindow ? '切到前台窗口' : '唤起应用窗口'}</span>
                        </button>
                        {task.hasVisibleWindow && (
                          <button
                            type="button"
                            role="menuitem"
                            className={styles.dropItem}
                            onClick={() => void handleQuitTrayApp(task, false)}
                          >
                            <span>关闭窗口</span>
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          className={`${styles.dropItem} ${styles.dropDanger}`}
                          onClick={() => void handleQuitTrayApp(task, true)}
                        >
                          <span>彻底退出应用</span>
                        </button>
                        <div className={styles.sep} />
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.dropItem}
                          onClick={() => handleHideFromTopbar(task.key)}
                        >
                          <span>从顶栏隐藏此图标</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.dropItem}
                          onClick={() =>
                            closeAnd(() => void window.desktopApi?.overlay.openSettings('desktop'))
                          }
                        >
                          <span>管理顶栏托盘应用…</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {overflowTrayCount > 0 && (
                <button
                  type="button"
                  className={styles.trayOverflowBtn}
                  onClick={(e) => {
                    closeAllMenus();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const anchorX = Math.round(window.screenX + rect.left + rect.width / 2);
                    void window.desktopApi?.overlay.toggleBackgroundTasks(anchorX);
                  }}
                  aria-label={`还有 ${overflowTrayCount} 个运行中的应用，点击查看全部`}
                  title={`还有 ${overflowTrayCount} 个运行中的应用`}
                >
                  +{overflowTrayCount}
                </button>
              )}
              <span className={styles.trayDivider} aria-hidden="true" />
            </div>
          )}

          <button
            type="button"
            className={styles.statusBtn}
            onClick={(e) => {
              closeAllMenus();
              const rect = e.currentTarget.getBoundingClientRect();
              const anchorX = Math.round(window.screenX + rect.left + rect.width / 2);
              void window.desktopApi?.overlay.toggleBackgroundTasks(anchorX);
            }}
            aria-label="后台任务与常驻应用管理"
            title="后台任务与常驻应用"
            data-testid="topbar-bgtasks-btn"
          >
            <MacBackgroundTrayIcon />
          </button>

          {telemetry.batteryPercent !== null && (
            <button
              type="button"
              className={styles.statusBtn}
              onClick={() =>
                void updateConfig({ showBatteryPercent: !config.showBatteryPercent })
              }
              aria-label={`电池电量 ${telemetry.batteryPercent}%${
                telemetry.batteryCharging ? '，充电中' : ''
              }`}
              title={`电池 ${telemetry.batteryPercent}%（点击切换百分比显示）`}
            >
              {config.showBatteryPercent && (
                <span className={styles.battPct}>{telemetry.batteryPercent}%</span>
              )}
              <MacBatteryIcon
                percent={telemetry.batteryPercent}
                charging={telemetry.batteryCharging}
              />
            </button>
          )}

          <button
            type="button"
            className={styles.statusBtn}
            onClick={() => {
              closeAllMenus();
              void window.desktopApi?.overlay.toggleControlCenter();
            }}
            aria-label={`网络状态：${telemetry.network.name}`}
            title={telemetry.network.name}
          >
            <MacWifiIcon
              connected={telemetry.network.connected}
              kind={telemetry.network.kind}
            />
          </button>

          <button
            type="button"
            className={styles.statusBtn}
            onClick={() => {
              closeAllMenus();
              void window.desktopApi?.system.toggleSystemSearch();
            }}
            aria-label="Windows 系统搜索 (Win+S)"
            title="Windows 系统搜索 (Win+S)"
            data-testid="topbar-spotlight-btn"
          >
            <MacSpotlightIcon />
          </button>

          <button
            type="button"
            className={styles.statusBtn}
            onClick={() => {
              closeAllMenus();
              void window.desktopApi?.overlay.toggleControlCenter();
            }}
            aria-label="打开控制中心"
            title="控制中心"
            data-testid="topbar-cc-btn"
          >
            <MacControlCenterIcon />
          </button>

          <button
            type="button"
            className={styles.clockBtn}
            onClick={() => {
              closeAllMenus();
              void window.desktopApi?.overlay.toggleWidgetsDrawer();
            }}
            aria-label={`当前时间 ${clock}，点击打开右侧小组件中心`}
            title="点击打开小组件中心"
            data-testid="topbar-clock-btn"
          >
            {clock}
          </button>
        </div>
      </header>
    </div>
  );
}

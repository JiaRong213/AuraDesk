import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DockItemView } from '@shared/types';
import {
  LiquidGlassCanvas,
  type LiquidGlassOpticalState,
} from '../components/LiquidGlassCanvas';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import {
  AuraConsoleDockIcon,
  DesktopDrawerDockIcon,
  SettingsAppIcon,
  StartMenuDockIcon,
  TrashDockIcon,
} from '../icons/AppIcons';
import { MacDockFolderIcon } from '../icons/MacStatusIcons';
import styles from './DockOverlay.module.css';

type ContextState =
  | {
      kind: 'app';
      item: DockItemView;
      x: number;
    }
  | {
      kind: 'util';
      utilKey: string;
      label: string;
      inRightCluster: boolean;
      x: number;
    };

const SIZE_MAP = {
  small: 42,
  medium: 50,
  large: 58,
} as const;

const MAX_MAG_MULTIPLIER = 1.46;
const MAG_RADIUS_PX = 148;
const LERP_FACTOR = 0.28;

export function DockOverlay() {
  const { config, updateConfig } = useBeautifierConfig();
  const [items, setItems] = useState<DockItemView[]>([]);
  const [drawerPreviewIcons, setDrawerPreviewIcons] = useState<string[]>([]);
  const [bouncingKey, setBouncingKey] = useState<string | null>(null);
  const [liquidRipple, setLiquidRipple] = useState<{ id: number; xPct: number } | null>(null);
  const [liveGlassReady, setLiveGlassReady] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextState | null>(null);
  const [revealed, setRevealed] = useState(true);

  const dockRef = useRef<HTMLElement>(null);
  const slotRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const baseCentersRef = useRef<Map<string, number>>(new Map());
  const currentScalesRef = useRef<Map<string, number>>(new Map());
  const pointerXRef = useRef<number | null>(null);
  const glassXRef = useRef<number>(50);
  const glassEnergyRef = useRef<number>(0);
  const opticalRef = useRef<LiquidGlassOpticalState>({
    mouseX: 0.5,
    hoverEnergy: 0,
    rippleX: 0.5,
    rippleStartMs: 0,
    dirty: false,
  });
  const rafRef = useRef<number>(0);
  const rippleTimerRef = useRef<number | null>(null);
  const contextDismissTimerRef = useRef<number | null>(null);

  const clearContextDismissTimer = useCallback(() => {
    if (contextDismissTimerRef.current !== null) {
      window.clearTimeout(contextDismissTimerRef.current);
      contextDismissTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const api = window.desktopApi;
    if (!api) return;
    void api.dock.getItems().then(setItems);
    void api.drawer
      .getView()
      .then((view) => {
        const previews = view.shortcuts
          .map((s) => s.iconDataUrl)
          .filter(Boolean)
          .slice(0, 4);
        if (previews.length > 0) setDrawerPreviewIcons(previews);
      })
      .catch(() => {});
    const u1 = api.dock.onItemsChange(setItems);
    return () => {
      u1();
    };
  }, []);

  useEffect(() => {
    setRevealed(!config.dockAutoHide);
  }, [config.dockAutoHide]);

  const setInteractive = useCallback((interactive: boolean) => {
    window.desktopApi?.overlay.setIgnoreMouse(!interactive);
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setInteractive(false);
      }
    };
    const onBlur = () => {
      setContextMenu(null);
      setInteractive(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, [contextMenu, setInteractive]);

  const basePx = SIZE_MAP[config.dockSize] ?? 50;
  const dockRadiusPx = Math.round((basePx * 0.225 + 12) * 10) / 10;
  const useLiveOpticalGlass = !config.dockScreenshotCompat && !config.reduceMotion;
  const useGlassPlate = config.dockIconStyle === 'glass-plate';
  const customIcons = config.customDockIcons || {};

  // Report exact screen DIP bounds of the Dock glass pill so Main Process BitBlt aligns pixel-for-pixel
  const reportGlassBounds = useCallback(() => {
    const nav = dockRef.current;
    const api = window.desktopApi;
    if (!nav || !api) return;
    const r = nav.getBoundingClientRect();
    if (r.width < 40 || r.height < 24) return;
    api.dock.reportGlassBounds({
      x: Math.round(window.screenX + r.left),
      y: Math.round(window.screenY + r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
  }, []);

  useEffect(() => {
    const nav = dockRef.current;
    if (!nav) return;
    const ro = new ResizeObserver(() => reportGlassBounds());
    ro.observe(nav);
    const id = requestAnimationFrame(reportGlassBounds);
    window.addEventListener('resize', reportGlassBounds);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
      window.removeEventListener('resize', reportGlassBounds);
    };
  }, [
    reportGlassBounds,
    basePx,
    items.length,
    config.showStartMenuInDock,
    config.showDesktopDrawerInDock,
    config.showFolderStackInDock,
    config.showWinSettingsInDock,
    config.showConsoleInDock,
    config.showTrashInDock,
    config.dockGlassStyle,
    config.dockScreenshotCompat,
    revealed,
  ]);

  const leftPinnedItems = useMemo(
    () => items.filter((i) => i.section === 'left'),
    [items]
  );
  const runningUnpinnedItems = useMemo(
    () => items.filter((i) => i.section === 'recent'),
    [items]
  );
  const rightPinnedItems = useMemo(
    () => items.filter((i) => i.section === 'right'),
    [items]
  );
  const hasRightCluster =
    rightPinnedItems.length > 0 ||
    config.showDesktopDrawerInDock ||
    config.showFolderStackInDock ||
    config.showWinSettingsInDock ||
    config.showConsoleInDock ||
    config.showTrashInDock;

  const stackFolderLabel = useMemo(() => {
    if (!config.dockFolderPath) return '下载';
    const parts = config.dockFolderPath.replace(/[\\/]+$/, '').split(/[\\/]/);
    return parts[parts.length - 1] || '下载';
  }, [config.dockFolderPath]);

  const measureBaseCenters = useCallback(() => {
    const map = new Map<string, number>();
    for (const [id, el] of slotRefs.current.entries()) {
      const rect = el.getBoundingClientRect();
      map.set(id, rect.left + rect.width / 2);
    }
    baseCentersRef.current = map;
  }, []);

  useEffect(() => {
    pointerXRef.current = null;
    currentScalesRef.current.clear();
    for (const el of slotRefs.current.values()) {
      const visual = el.querySelector<HTMLElement>('[data-dock-visual]');
      if (visual) {
        visual.style.width = `${basePx}px`;
        visual.style.height = `${basePx}px`;
        visual.style.transform = 'translate3d(0, 0, 0)';
      }
    }
    const id = requestAnimationFrame(measureBaseCenters);
    return () => cancelAnimationFrame(id);
  }, [
    basePx,
    items.length,
    config.dockMagnification,
    config.reduceMotion,
    config.showStartMenuInDock,
    config.showDesktopDrawerInDock,
    config.showFolderStackInDock,
    config.showWinSettingsInDock,
    config.showConsoleInDock,
    config.showTrashInDock,
    measureBaseCenters,
  ]);

  // Continuous 60fps Apple cosine fisheye wave + Hyper Liquid Glass fluid caustic tracking
  const runWaveLoop = useCallback(() => {
    rafRef.current = 0;
    const enableMag = config.dockMagnification && !config.reduceMotion;
    const rawPointerX = pointerXRef.current;
    const pointerX = enableMag ? rawPointerX : null;
    let stillMoving = false;

    // Update GPU-driven liquid glass cursor optics with smooth fluid inertia (0 React re-renders)
    const nav = dockRef.current;
    if (nav && !config.reduceMotion) {
      const rect = nav.getBoundingClientRect();
      const targetEnergy = rawPointerX !== null ? 1 : 0;
      const targetPct =
        rawPointerX !== null && rect.width > 0
          ? Math.max(0, Math.min(100, ((rawPointerX - rect.left) / rect.width) * 100))
          : glassXRef.current;

      const nextX =
        Math.abs(targetPct - glassXRef.current) < 0.08
          ? targetPct
          : glassXRef.current + (targetPct - glassXRef.current) * 0.18;
      const nextE =
        Math.abs(targetEnergy - glassEnergyRef.current) < 0.008
          ? targetEnergy
          : glassEnergyRef.current + (targetEnergy - glassEnergyRef.current) * 0.14;

      if (Math.abs(targetPct - nextX) >= 0.08 || Math.abs(targetEnergy - nextE) >= 0.008) {
        stillMoving = true;
      }

      glassXRef.current = nextX;
      glassEnergyRef.current = nextE;

      nav.style.setProperty('--mx-pct', `${nextX.toFixed(2)}%`);
      nav.style.setProperty('--prism-angle', `${(104 + (nextX - 50) * 0.68).toFixed(1)}deg`);
      nav.style.setProperty('--hover-e', nextE.toFixed(3));

      opticalRef.current.mouseX = nextX / 100;
      opticalRef.current.hoverEnergy = nextE;
      opticalRef.current.dirty = true;
      window.dispatchEvent(new Event('auradesk-glass-wake'));
    }

    for (const [id, el] of slotRefs.current.entries()) {
      const visual = el.querySelector<HTMLElement>('[data-dock-visual]');
      if (!visual) continue;

      let targetScale = 1;
      if (pointerX !== null) {
        const liveRect = el.getBoundingClientRect();
        const baseCenter = baseCentersRef.current.get(id) ?? liveRect.left + liveRect.width / 2;
        const center = baseCenter * 0.65 + (liveRect.left + liveRect.width / 2) * 0.35;
        const dist = Math.abs(pointerX - center);
        if (dist < MAG_RADIUS_PX) {
          const cosineBell = (Math.cos((dist / MAG_RADIUS_PX) * Math.PI) + 1) * 0.5;
          targetScale = 1 + (MAX_MAG_MULTIPLIER - 1) * cosineBell;
        }
      }

      const prevScale = currentScalesRef.current.get(id) ?? 1;
      const nextScale =
        Math.abs(targetScale - prevScale) < 0.003
          ? targetScale
          : prevScale + (targetScale - prevScale) * LERP_FACTOR;

      if (Math.abs(targetScale - nextScale) >= 0.003) stillMoving = true;
      currentScalesRef.current.set(id, nextScale);

      const px = Math.round(basePx * nextScale * 10) / 10;
      const liftY = Math.round((nextScale - 1) * basePx * 0.25 * 10) / 10;
      visual.style.width = `${px}px`;
      visual.style.height = `${px}px`;
      visual.style.transform =
        liftY > 0.1 ? `translate3d(0, -${liftY}px, 0)` : 'translate3d(0, 0, 0)';
    }

    if (stillMoving) rafRef.current = requestAnimationFrame(runWaveLoop);
  }, [basePx, config.dockMagnification, config.reduceMotion]);

  const scheduleWave = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(runWaveLoop);
  }, [runWaveLoop]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (rippleTimerRef.current !== null) window.clearTimeout(rippleTimerRef.current);
      clearContextDismissTimer();
    };
  }, [clearContextDismissTimer]);

  const triggerLiquidRipple = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (config.reduceMotion) return;
      const nav = dockRef.current;
      if (!nav) return;
      const navRect = nav.getBoundingClientRect();
      const targetRect = e.currentTarget.getBoundingClientRect();
      const centerX = targetRect.left + targetRect.width / 2;
      const xPct =
        navRect.width > 0
          ? Math.max(4, Math.min(96, ((centerX - navRect.left) / navRect.width) * 100))
          : 50;
      if (rippleTimerRef.current !== null) window.clearTimeout(rippleTimerRef.current);
      opticalRef.current.rippleX = xPct / 100;
      opticalRef.current.rippleStartMs = performance.now();
      opticalRef.current.dirty = true;
      window.dispatchEvent(new Event('auradesk-glass-wake'));
      setLiquidRipple({ id: Date.now(), xPct });
      rippleTimerRef.current = window.setTimeout(() => {
        setLiquidRipple(null);
        rippleTimerRef.current = null;
      }, 560);
    },
    [config.reduceMotion]
  );

  const registerSlot = useCallback(
    (id: string) => (node: HTMLButtonElement | null) => {
      if (node) slotRefs.current.set(id, node);
      else {
        slotRefs.current.delete(id);
        currentScalesRef.current.delete(id);
      }
    },
    []
  );

  const handleDockMouseEnter = (e: React.MouseEvent) => {
    clearContextDismissTimer();
    setInteractive(true);
    if (config.dockAutoHide) setRevealed(true);
    measureBaseCenters();
    pointerXRef.current = e.clientX;
    scheduleWave();
  };

  const handleDockMouseMove = (e: React.MouseEvent) => {
    pointerXRef.current = e.clientX;
    scheduleWave();
  };

  const handleDockMouseLeave = () => {
    pointerXRef.current = null;
    scheduleWave();
    if (!contextMenu) {
      setInteractive(false);
      if (config.dockAutoHide) setRevealed(false);
    }
  };

  const closeMenu = () => {
    clearContextDismissTimer();
    setContextMenu(null);
    setInteractive(false);
  };

  const handleActivate = (e: React.MouseEvent<HTMLButtonElement>, item: DockItemView) => {
    triggerLiquidRipple(e);
    setContextMenu(null);
    if (item.runningWindows.length === 0) {
      setBouncingKey(item.key);
      setTimeout(() => setBouncingKey((k) => (k === item.key ? null : k)), 820);
    }
    void window.desktopApi?.dock.activateItem(item.key);
  };

  const calcMenuX = (e: React.MouseEvent): number => {
    const anchorRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const menuWidth = 212;
    const centeredLeft = anchorRect.left + anchorRect.width / 2 - menuWidth / 2;
    return Math.round(Math.min(window.innerWidth - menuWidth - 12, Math.max(12, centeredLeft)));
  };

  const handleAppContext = (e: React.MouseEvent, item: DockItemView) => {
    e.preventDefault();
    e.stopPropagation();
    clearContextDismissTimer();
    pointerXRef.current = null;
    scheduleWave();
    setInteractive(true);
    setContextMenu({ kind: 'app', item, x: calcMenuX(e) });
  };

  const handleUtilContext = (
    e: React.MouseEvent,
    utilKey: string,
    label: string,
    inRightCluster = true
  ) => {
    e.preventDefault();
    e.stopPropagation();
    clearContextDismissTimer();
    pointerXRef.current = null;
    scheduleWave();
    setInteractive(true);
    setContextMenu({ kind: 'util', utilKey, label, inRightCluster, x: calcMenuX(e) });
  };

  const hideBuiltInUtil = (utilKey: string) => {
    if (utilKey === 'util:start') void updateConfig({ showStartMenuInDock: false });
    else if (utilKey === 'util:drawer') void updateConfig({ showDesktopDrawerInDock: false });
    else if (utilKey === 'util:folder') void updateConfig({ showFolderStackInDock: false });
    else if (utilKey === 'util:settings') void updateConfig({ showWinSettingsInDock: false });
    else if (utilKey === 'util:console') void updateConfig({ showConsoleInDock: false });
    else if (utilKey === 'util:trash') void updateConfig({ showTrashInDock: false });
  };

  const handleOpenFolderStack = (e: React.MouseEvent<HTMLButtonElement>) => {
    triggerLiquidRipple(e);
    const rect = e.currentTarget.getBoundingClientRect();
    const screenAnchorX = Math.round(window.screenX + rect.left + rect.width / 2);
    void window.desktopApi?.overlay.toggleFolderStack(screenAnchorX);
  };

  const handleOpenDesktopDrawer = (e: React.MouseEvent<HTMLButtonElement>) => {
    triggerLiquidRipple(e);
    const rect = e.currentTarget.getBoundingClientRect();
    const screenAnchorX = Math.round(window.screenX + rect.left + rect.width / 2);
    void window.desktopApi?.overlay.toggleDesktopDrawer(screenAnchorX);
  };

  const renderUtilVisual = (utilKey: string, fallbackNode: React.ReactNode) => {
    const customUrl = customIcons[utilKey];
    if (customUrl) {
      return (
        <span className={styles.customIconFrame}>
          <img src={customUrl} alt="" className={styles.customIconImg} draggable={false} />
        </span>
      );
    }
    return fallbackNode;
  };

  const renderRealAppSlot = (item: DockItemView, testIdx: number) => {
    const isRunning = item.runningWindows.length > 0;
    const isBouncing = bouncingKey === item.key;

    return (
      <button
        key={item.key}
        ref={registerSlot(`app:${item.key}`)}
        type="button"
        className={`${styles.item} ${isBouncing ? styles.bouncing : ''}`}
        onClick={(e) => handleActivate(e, item)}
        onContextMenu={(e) => handleAppContext(e, item)}
        aria-label={`${item.name}${
          isRunning ? (item.isForeground ? '（当前活动窗口）' : '（运行中）') : '（点击启动）'
        }`}
        data-testid={`dock-app-${testIdx}`}
      >
        <div
          className={styles.visual}
          data-dock-visual="true"
          style={{ width: `${basePx}px`, height: `${basePx}px` }}
        >
          <span className={styles.tooltip} aria-hidden="true">
            {item.name}
            {item.runningWindows.length > 1 ? ` (${item.runningWindows.length})` : ''}
          </span>
          {item.hasCustomIcon || item.iconShape === 'full-squircle' ? (
            <span className={styles.squircleFull}>
              <img
                src={item.iconDataUrl}
                alt=""
                className={styles.squircleFullImg}
                draggable={false}
              />
            </span>
          ) : useGlassPlate ? (
            <span className={styles.glassPlate}>
              <img
                src={item.iconDataUrl}
                alt=""
                className={styles.plateIconImg}
                draggable={false}
              />
            </span>
          ) : (
            <img
              src={item.iconDataUrl}
              alt=""
              className={styles.realIconImg}
              draggable={false}
            />
          )}
        </div>
        <span
          className={`${styles.indicator} ${
            isRunning ? (item.isForeground ? styles.indicatorFg : styles.indicatorRunning) : ''
          }`}
          aria-hidden="true"
        />
      </button>
    );
  };

  return (
    <div
      className={styles.canvas}
      onMouseEnter={clearContextDismissTimer}
      onMouseLeave={() => {
        if (contextMenu) {
          clearContextDismissTimer();
          contextDismissTimerRef.current = window.setTimeout(() => {
            setContextMenu(null);
            setInteractive(false);
          }, 320);
        }
      }}
      onClick={() => {
        if (contextMenu) closeMenu();
      }}
    >
      {config.dockAutoHide && !revealed && (
        <div
          className={styles.autoHideSensor}
          onMouseEnter={() => {
            setRevealed(true);
            setInteractive(true);
          }}
          aria-hidden="true"
        />
      )}

      {contextMenu && (
        <div
          className={styles.contextMenu}
          style={{ left: `${contextMenu.x}px` }}
          role="menu"
          onMouseEnter={() => {
            clearContextDismissTimer();
            setInteractive(true);
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.kind === 'app' ? (
            <>
              <div className={styles.contextHeader}>{contextMenu.item.name}</div>
              <button
                type="button"
                role="menuitem"
                className={styles.contextItem}
                onClick={() => {
                  const target = contextMenu.item;
                  closeMenu();
                  void window.desktopApi?.dock.launchNew(target.exePath, target.args);
                }}
              >
                打开新窗口
              </button>

              {contextMenu.item.runningWindows.length > 0 && (
                <>
                  <div className={styles.contextSep} />
                  {contextMenu.item.runningWindows.slice(0, 4).map((w) => (
                    <button
                      key={w.hwnd}
                      type="button"
                      role="menuitem"
                      className={styles.contextItem}
                      onClick={() => {
                        const key = contextMenu.item.key;
                        closeMenu();
                        void window.desktopApi?.dock.activateItem(key);
                      }}
                    >
                      <span className={styles.winTitleCut}>{w.title}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      const first = contextMenu.item.runningWindows[0];
                      closeMenu();
                      if (first) void window.desktopApi?.dock.minimizeHwnd(first.hwnd);
                    }}
                  >
                    最小化
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.contextItem} ${styles.contextDanger}`}
                    onClick={() => {
                      const first = contextMenu.item.runningWindows[0];
                      closeMenu();
                      if (first) void window.desktopApi?.dock.closeHwnd(first.hwnd);
                    }}
                  >
                    退出窗口
                  </button>
                </>
              )}

              <div className={styles.contextSep} />
              <button
                type="button"
                role="menuitem"
                className={styles.contextItem}
                onClick={() => {
                  const key = contextMenu.item.key;
                  closeMenu();
                  void window.desktopApi?.dock.pickCustomIcon(key);
                }}
              >
                自定义应用图标…
              </button>
              {contextMenu.item.hasCustomIcon && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.contextItem}
                  onClick={() => {
                    const key = contextMenu.item.key;
                    closeMenu();
                    void window.desktopApi?.dock.resetCustomIcon(key);
                  }}
                >
                  恢复默认图标
                </button>
              )}

              <div className={styles.contextSep} />
              {contextMenu.item.section === 'right' ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      const idOrExe = contextMenu.item.pinnedId ?? contextMenu.item.exePath;
                      closeMenu();
                      void window.desktopApi?.dock.movePinnedSection(idOrExe, 'left');
                    }}
                  >
                    移至左侧固定区
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.contextItem} ${styles.contextDanger}`}
                    onClick={() => {
                      const idOrExe = contextMenu.item.pinnedId ?? contextMenu.item.exePath;
                      closeMenu();
                      void window.desktopApi?.dock.unpinRightApp(idOrExe);
                    }}
                  >
                    从右侧区移除
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      closeMenu();
                      void window.desktopApi?.dock.pickRightAppDialog();
                    }}
                  >
                    添加应用到右侧区…
                  </button>
                </>
              ) : contextMenu.item.section === 'left' ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      const idOrExe = contextMenu.item.pinnedId ?? contextMenu.item.exePath;
                      closeMenu();
                      void window.desktopApi?.dock.movePinnedSection(idOrExe, 'right');
                    }}
                  >
                    移至右侧区
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      const idOrExe = contextMenu.item.pinnedId ?? contextMenu.item.exePath;
                      closeMenu();
                      void window.desktopApi?.dock.unpinApp(idOrExe);
                    }}
                  >
                    从程序坞中移除
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      closeMenu();
                      void window.desktopApi?.dock.pickAppDialog();
                    }}
                  >
                    固定其他本机应用…
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      const item = contextMenu.item;
                      closeMenu();
                      void window.desktopApi?.dock.pinApp({
                        name: item.name,
                        exePath: item.exePath,
                        args: item.args,
                      });
                    }}
                  >
                    固定到左侧区
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      const item = contextMenu.item;
                      closeMenu();
                      void window.desktopApi?.dock.pinRightApp({
                        name: item.name,
                        exePath: item.exePath,
                        args: item.args,
                      });
                    }}
                  >
                    固定到右侧区
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <div className={styles.contextHeader}>{contextMenu.label}</div>
              {contextMenu.inRightCluster && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.contextItem}
                    onClick={() => {
                      closeMenu();
                      void window.desktopApi?.dock.pickRightAppDialog();
                    }}
                  >
                    添加本机应用到右侧区…
                  </button>
                  <div className={styles.contextSep} />
                </>
              )}
              <button
                type="button"
                role="menuitem"
                className={styles.contextItem}
                onClick={() => {
                  const key = contextMenu.utilKey;
                  closeMenu();
                  void window.desktopApi?.dock.pickCustomIcon(key);
                }}
              >
                自定义图标…
              </button>
              {Boolean(customIcons[contextMenu.utilKey]) && (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.contextItem}
                  onClick={() => {
                    const key = contextMenu.utilKey;
                    closeMenu();
                    void window.desktopApi?.dock.resetCustomIcon(key);
                  }}
                >
                  恢复默认图标
                </button>
              )}
              <div className={styles.contextSep} />
              <button
                type="button"
                role="menuitem"
                className={`${styles.contextItem} ${styles.contextDanger}`}
                onClick={() => {
                  const key = contextMenu.utilKey;
                  closeMenu();
                  hideBuiltInUtil(key);
                }}
              >
                {contextMenu.inRightCluster ? '从右侧区隐藏此项' : '从程序坞隐藏此项'}
              </button>
            </>
          )}
        </div>
      )}

      {/* Hyper Liquid Glass Optical Dock */}
      <nav
        ref={dockRef}
        className={`${styles.dock} ${!revealed ? styles.dockHidden : ''} ${
          useLiveOpticalGlass && liveGlassReady ? styles.dockLiveActive : ''
        } ${
          config.dockGlassStyle === 'frosted-blur'
            ? styles.dockStyleFrosted
            : styles.dockStyleCrystal
        }`}
        style={
          {
            '--dock-base-px': `${basePx}px`,
            '--mx-pct': '50%',
            '--prism-angle': '104deg',
            '--hover-e': '0',
          } as React.CSSProperties
        }
        role="toolbar"
        aria-label="AuraDesk 液态玻璃程序坞"
        data-testid="real-dock"
        data-glass-style={config.dockGlassStyle}
        onMouseEnter={handleDockMouseEnter}
        onMouseMove={handleDockMouseMove}
        onMouseLeave={handleDockMouseLeave}
      >
        {/* Dual-Engine Liquid Glass Shell: Crystal Drop OR Frosted Blur Glass */}
        <div
          className={`${styles.dockGlassLayer} ${
            useLiveOpticalGlass && liveGlassReady ? styles.dockGlassLive : ''
          }`}
          aria-hidden="true"
        >
          <LiquidGlassCanvas
            active={useLiveOpticalGlass}
            theme={config.theme}
            glassStyle={config.dockGlassStyle}
            glassOpacity={config.glassOpacity}
            refraction={config.dockLiquidRefraction}
            borderRadiusPx={dockRadiusPx}
            opticalRef={opticalRef}
            onLiveReadyChange={setLiveGlassReady}
            className={styles.webglCanvas}
          />
          {(!useLiveOpticalGlass || !liveGlassReady) && (
            <>
              <div className={styles.glassSheen} />
              <div className={styles.glassMeniscusTop} />
              {!config.reduceMotion && <div className={styles.glassAmbientDrift} />}
              {!config.reduceMotion && <div className={styles.glassCausticCursor} />}
              <div className={styles.glassBottomCaustic} />
              <div className={styles.glassMicroGrain} />
              {liquidRipple && (
                <span
                  key={liquidRipple.id}
                  className={styles.glassRipple}
                  style={{ '--ripple-x': `${liquidRipple.xPct.toFixed(1)}%` } as React.CSSProperties}
                />
              )}
            </>
          )}
          <div className={styles.glassPrismaticRim} />
        </div>

        {/* Section 1: Start Menu (Win Key) + Left Pinned Real Windows Apps */}
        {config.showStartMenuInDock && (
          <button
            ref={registerSlot('util:start')}
            type="button"
            className={styles.item}
            onClick={(e) => {
              triggerLiquidRipple(e);
              void window.desktopApi?.system.toggleStartMenu();
            }}
            onContextMenu={(e) => handleUtilContext(e, 'util:start', '开始菜单', false)}
            aria-label="打开 Windows 开始菜单（等同于按 Win 键）"
            data-testid="dock-start-menu"
          >
            <div
              className={styles.visual}
              data-dock-visual="true"
              style={{ width: `${basePx}px`, height: `${basePx}px` }}
            >
              <span className={styles.tooltip} aria-hidden="true">
                开始菜单 (Win)
              </span>
              {renderUtilVisual('util:start', <StartMenuDockIcon className={styles.svgFill} />)}
            </div>
            <span className={styles.indicator} aria-hidden="true" />
          </button>
        )}

        {leftPinnedItems.map((item, idx) => renderRealAppSlot(item, idx))}

        {/* Section 2: Recent Unpinned Running Apps (native macOS-style capped section) */}
        {runningUnpinnedItems.length > 0 && (
          <>
            <span className={styles.divider} role="separator" aria-orientation="vertical" />
            {runningUnpinnedItems.map((item, idx) =>
              renderRealAppSlot(item, leftPinnedItems.length + idx)
            )}
          </>
        )}

        {/* Section 3: Customizable Right Cluster -> User Right Apps + Optional Built-in Utilities */}
        {hasRightCluster && (
          <span className={styles.divider} role="separator" aria-orientation="vertical" />
        )}

        {rightPinnedItems.map((item, idx) =>
          renderRealAppSlot(item, leftPinnedItems.length + runningUnpinnedItems.length + idx)
        )}

        {config.showDesktopDrawerInDock && (
          <button
            ref={registerSlot('util:drawer')}
            type="button"
            className={styles.item}
            onClick={handleOpenDesktopDrawer}
            onContextMenu={(e) => handleUtilContext(e, 'util:drawer', '桌面收纳栏', true)}
            aria-label="打开桌面快捷方式收纳栏"
            data-testid="dock-desktop-drawer"
          >
            <div
              className={styles.visual}
              data-dock-visual="true"
              style={{ width: `${basePx}px`, height: `${basePx}px` }}
            >
              <span className={styles.tooltip} aria-hidden="true">
                桌面收纳栏
              </span>
              {renderUtilVisual(
                'util:drawer',
                <DesktopDrawerDockIcon
                  className={
                    drawerPreviewIcons.length > 0 ? styles.drawerPreviewTile : styles.svgFill
                  }
                  previewIcons={drawerPreviewIcons}
                />
              )}
            </div>
            <span className={styles.indicator} aria-hidden="true" />
          </button>
        )}

        {config.showFolderStackInDock && (
          <button
            ref={registerSlot('util:folder')}
            type="button"
            className={styles.item}
            onClick={handleOpenFolderStack}
            onContextMenu={(e) => handleUtilContext(e, 'util:folder', stackFolderLabel, true)}
            aria-label={`打开「${stackFolderLabel}」文件夹栈预览`}
            data-testid="dock-folder-stack"
          >
            <div
              className={styles.visual}
              data-dock-visual="true"
              style={{ width: `${basePx}px`, height: `${basePx}px` }}
            >
              <span className={styles.tooltip} aria-hidden="true">
                {stackFolderLabel}
              </span>
              {renderUtilVisual('util:folder', <MacDockFolderIcon className={styles.svgFill} />)}
            </div>
            <span className={styles.indicator} aria-hidden="true" />
          </button>
        )}

        {config.showWinSettingsInDock && (
          <button
            ref={registerSlot('util:settings')}
            type="button"
            className={styles.item}
            onClick={(e) => {
              triggerLiquidRipple(e);
              void window.desktopApi?.system.openWinSettings('home');
            }}
            onContextMenu={(e) => handleUtilContext(e, 'util:settings', '系统设置', true)}
            aria-label="打开 Windows 系统设置"
            data-testid="dock-settings"
          >
            <div
              className={styles.visual}
              data-dock-visual="true"
              style={{ width: `${basePx}px`, height: `${basePx}px` }}
            >
              <span className={styles.tooltip} aria-hidden="true">
                系统设置
              </span>
              {renderUtilVisual('util:settings', <SettingsAppIcon className={styles.svgFill} />)}
            </div>
            <span className={styles.indicator} aria-hidden="true" />
          </button>
        )}

        {config.showConsoleInDock && (
          <button
            ref={registerSlot('util:console')}
            type="button"
            className={styles.item}
            onClick={(e) => {
              triggerLiquidRipple(e);
              void window.desktopApi?.overlay.openSettings('appearance');
            }}
            onContextMenu={(e) => handleUtilContext(e, 'util:console', '控制台', true)}
            aria-label="打开 AuraDesk 控制台"
            data-testid="dock-console"
          >
            <div
              className={styles.visual}
              data-dock-visual="true"
              style={{ width: `${basePx}px`, height: `${basePx}px` }}
            >
              <span className={styles.tooltip} aria-hidden="true">
                控制台
              </span>
              {renderUtilVisual('util:console', <AuraConsoleDockIcon className={styles.svgFill} />)}
            </div>
            <span className={styles.indicator} aria-hidden="true" />
          </button>
        )}

        {config.showTrashInDock && (
          <button
            ref={registerSlot('util:trash')}
            type="button"
            className={styles.item}
            onClick={(e) => {
              triggerLiquidRipple(e);
              void window.desktopApi?.dock.openRecycleBin();
            }}
            onContextMenu={(e) => handleUtilContext(e, 'util:trash', '废纸篓', true)}
            aria-label="打开 Windows 回收站"
            data-testid="dock-recycle-bin"
          >
            <div
              className={styles.visual}
              data-dock-visual="true"
              style={{ width: `${basePx}px`, height: `${basePx}px` }}
            >
              <span className={styles.tooltip} aria-hidden="true">
                废纸篓
              </span>
              {renderUtilVisual('util:trash', <TrashDockIcon className={styles.svgFill} />)}
            </div>
            <span className={styles.indicator} aria-hidden="true" />
          </button>
        )}
      </nav>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  ExternalLink,
  FolderOpen,
  Pin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { TOPBAR_HEIGHT } from '@shared/defaults';
import type { DesktopDrawerItem, DesktopDrawerView } from '@shared/types';
import { LiquidGlassCanvas } from '../components/LiquidGlassCanvas';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import styles from './DesktopWidgetsOverlay.module.css';

type ShelfTab = 'shortcuts' | 'files';

interface TileMenuState {
  item: DesktopDrawerItem;
  x: number;
  y: number;
}

function getInitialPadTop(): number {
  const raw = new URLSearchParams(window.location.search).get('padTop');
  const n = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(n) && n > 0 && n <= 120 ? n : 0;
}

function getGreeting(hour: number): string {
  if (hour < 6) return '夜深了，注意休息';
  if (hour < 12) return '早安';
  if (hour < 18) return '午后好';
  return '晚上好';
}

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => i);

export function DesktopWidgetsOverlay() {
  const { config, updateConfig } = useBeautifierConfig();
  const [padTop] = useState(() => getInitialPadTop());
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState<DesktopDrawerView | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<ShelfTab>('shortcuts');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [tileMenu, setTileMenu] = useState<TileMenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [clockGlassReady, setClockGlassReady] = useState(false);
  const [shelfGlassReady, setShelfGlassReady] = useState(false);

  const clockCardRef = useRef<HTMLElement>(null);
  const shelfCardRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const interactiveRef = useRef(false);
  const inCardCountRef = useRef(0);
  const lastLoadAtRef = useRef(0);

  const useLiveOpticalGlass = !config.dockScreenshotCompat && !config.reduceMotion;

  // Report exact screen DIP bounding box of visible widget cards for Main Process behind-widget BitBlt capture
  const reportWidgetGlassBounds = useCallback(() => {
    const api = window.desktopApi;
    if (!api) return;
    const rects: DOMRect[] = [];
    if (clockCardRef.current) rects.push(clockCardRef.current.getBoundingClientRect());
    if (shelfCardRef.current) rects.push(shelfCardRef.current.getBoundingClientRect());
    const valid = rects.filter((r) => r.width >= 40 && r.height >= 40);
    if (valid.length === 0) return;
    const minLeft = Math.min(...valid.map((r) => r.left));
    const minTop = Math.min(...valid.map((r) => r.top));
    const maxRight = Math.max(...valid.map((r) => r.right));
    const maxBottom = Math.max(...valid.map((r) => r.bottom));
    api.widgets.reportGlassBounds({
      x: Math.round(window.screenX + minLeft),
      y: Math.round(window.screenY + minTop),
      width: Math.round(maxRight - minLeft),
      height: Math.round(maxBottom - minTop),
    });
  }, []);

  useEffect(() => {
    const ro = new ResizeObserver(() => reportWidgetGlassBounds());
    if (clockCardRef.current) ro.observe(clockCardRef.current);
    if (shelfCardRef.current) ro.observe(shelfCardRef.current);
    const id = requestAnimationFrame(reportWidgetGlassBounds);
    window.addEventListener('resize', reportWidgetGlassBounds);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
      window.removeEventListener('resize', reportWidgetGlassBounds);
    };
  }, [
    reportWidgetGlassBounds,
    config.widgetBarShowClock,
    config.widgetBarShowAppShelf,
    config.widgetBarClockStyle,
    config.widgetBarPosition,
    config.dockGlassStyle,
    config.dockScreenshotCompat,
  ]);

  const setInteractive = useCallback((interactive: boolean) => {
    if (interactiveRef.current === interactive) return;
    interactiveRef.current = interactive;
    window.desktopApi?.overlay.setIgnoreMouse(!interactive);
  }, []);

  const enterCard = useCallback(() => {
    inCardCountRef.current += 1;
    setInteractive(true);
  }, [setInteractive]);

  const leaveCard = useCallback(() => {
    inCardCountRef.current = Math.max(0, inCardCountRef.current - 1);
    if (inCardCountRef.current === 0 && !tileMenu) {
      setInteractive(false);
    }
  }, [setInteractive, tileMenu]);

  const loadDesktop = useCallback((force = false) => {
    const nowTs = Date.now();
    if (!force && nowTs - lastLoadAtRef.current < 2000) return;
    lastLoadAtRef.current = nowTs;
    setLoading(true);
    void window.desktopApi?.drawer
      .getView()
      .then((res) => setView(res))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!config.widgetBarShowAppShelf) return;
    loadDesktop(true);
    const refreshId = window.setInterval(() => loadDesktop(false), 30_000);
    return () => window.clearInterval(refreshId);
  }, [config.widgetBarShowAppShelf, loadDesktop]);

  useEffect(() => {
    if (!tileMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTileMenu(null);
        if (inCardCountRef.current === 0) setInteractive(false);
      }
    };
    const onBlur = () => {
      setTileMenu(null);
      inCardCountRef.current = 0;
      setInteractive(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, [tileMenu, setInteractive]);

  const activeItems = useMemo(() => {
    if (!view) return [];
    const list = tab === 'shortcuts' ? view.shortcuts : view.files;
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((it) => it.name.toLowerCase().includes(q));
  }, [view, tab, query]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 1900);
  };

  const handleOpenItem = (item: DesktopDrawerItem) => {
    setTileMenu(null);
    void window.desktopApi?.drawer.openItem(item.fullPath);
  };

  const handleTileContext = (e: React.MouseEvent, item: DesktopDrawerItem) => {
    e.preventDefault();
    e.stopPropagation();
    setInteractive(true);
    const menuW = 166;
    const menuH = item.kind === 'shortcut' ? 136 : 76;
    const x = Math.min(window.innerWidth - menuW - 8, Math.max(8, e.clientX));
    const y = Math.min(window.innerHeight - menuH - 8, Math.max(padTop + TOPBAR_HEIGHT + 8, e.clientY));
    setTileMenu({ item, x, y });
  };

  const handlePin = async (item: DesktopDrawerItem, side: 'left' | 'right') => {
    setTileMenu(null);
    const payload = {
      name: item.name,
      exePath: item.targetPath || item.fullPath,
      args: item.targetArgs,
    };
    if (side === 'right') {
      await window.desktopApi?.dock.pinRightApp(payload);
      showToast(`已添加到 Dock 右侧区`);
    } else {
      await window.desktopApi?.dock.pinApp(payload);
      showToast(`已固定到 Dock 左侧区`);
    }
  };

  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const hourDeg = ((hours % 12) + minutes / 60) * 30;
  const minDeg = (minutes + seconds / 60) * 6;
  const secDeg = seconds * 6;

  const hhmm = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const secStr = String(seconds).padStart(2, '0');
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日`;
  const weekdayLabel = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(now);

  const toggleClockStyle = () => {
    void updateConfig({
      widgetBarClockStyle: config.widgetBarClockStyle === 'analog' ? 'digital' : 'analog',
    });
  };

  const glassStyleClass =
    config.dockGlassStyle === 'frosted-blur' ? styles.cardFrosted : styles.cardCrystal;

  return (
    <div
      className={styles.stage}
      style={{ paddingTop: `${padTop + TOPBAR_HEIGHT + 14}px` }}
      onClick={() => {
        if (tileMenu) setTileMenu(null);
      }}
      data-testid="desktop-widgets-bar"
      data-glass-style={config.dockGlassStyle}
    >
      {/* Widget 1: Clock Widget (Shared WebGL2 Optical Glass Engine synced with Dock) */}
      {config.widgetBarShowClock && (
        <section
          ref={clockCardRef}
          className={`${styles.card} ${styles.clockCard} ${glassStyleClass} ${
            useLiveOpticalGlass && clockGlassReady ? styles.cardLive : ''
          }`}
          onMouseEnter={enterCard}
          onMouseLeave={leaveCard}
          aria-label="桌面时钟小组件"
          data-testid="widget-clock-card"
        >
          <div className={styles.cardGlassLayer} aria-hidden="true">
            <LiquidGlassCanvas
              source="widgets"
              active={useLiveOpticalGlass}
              theme={config.theme}
              glassStyle={config.dockGlassStyle}
              glassOpacity={config.glassOpacity}
              refraction={config.dockLiquidRefraction}
              borderRadiusPx={22}
              onLiveReadyChange={setClockGlassReady}
              className={styles.webglCanvas}
            />
            {(!useLiveOpticalGlass || !clockGlassReady) && <div className={styles.cardGlassFallback} />}
            <div className={styles.cardGlassRim} />
          </div>

          <div className={styles.cardContent}>
            <button
              type="button"
              className={styles.clockModeBtn}
              onClick={toggleClockStyle}
              aria-label={
                config.widgetBarClockStyle === 'analog' ? '切换为数字时钟' : '切换为指针时钟'
              }
              title={
                config.widgetBarClockStyle === 'analog' ? '切换为大号数字时钟' : '切换为经典指针表盘'
              }
            >
              <Clock size={12} />
            </button>

            {config.widgetBarClockStyle === 'analog' ? (
              <div className={styles.analogLayout}>
                <svg
                  viewBox="0 0 120 120"
                  className={styles.analogDial}
                  aria-hidden="true"
                >
                  <circle cx="60" cy="60" r="56" className={styles.dialBg} />
                  <circle cx="60" cy="60" r="54.5" className={styles.dialRim} />
                  {DIAL_TICKS.map((t) => {
                    const isMajor = t % 5 === 0;
                    const isQuarter = t % 15 === 0;
                    const r1 = isQuarter ? 42 : isMajor ? 45 : 48.5;
                    return (
                      <line
                        key={t}
                        x1="60"
                        y1={60 - r1}
                        x2="60"
                        y2="9"
                        transform={`rotate(${t * 6} 60 60)`}
                        className={
                          isQuarter
                            ? styles.tickQuarter
                            : isMajor
                              ? styles.tickMajor
                              : styles.tickMinor
                        }
                      />
                    );
                  })}
                  <line
                    x1="60"
                    y1="64"
                    x2="60"
                    y2="31"
                    transform={`rotate(${hourDeg} 60 60)`}
                    className={styles.handHour}
                  />
                  <line
                    x1="60"
                    y1="66"
                    x2="60"
                    y2="21"
                    transform={`rotate(${minDeg} 60 60)`}
                    className={styles.handMinute}
                  />
                  <line
                    x1="60"
                    y1="72"
                    x2="60"
                    y2="16"
                    transform={`rotate(${secDeg} 60 60)`}
                    className={styles.handSecond}
                  />
                  <circle cx="60" cy="60" r="3.4" className={styles.centerPin} />
                  <circle cx="60" cy="60" r="1.4" className={styles.centerPinCore} />
                </svg>

                <div className={styles.analogMeta}>
                  <div className={styles.analogTime}>{hhmm}</div>
                  <div className={styles.analogDate}>
                    {dateLabel} {weekdayLabel}
                  </div>
                  <div className={styles.analogGreet}>{getGreeting(hours)}</div>
                </div>
              </div>
            ) : (
              <div className={styles.digitalLayout}>
                <div className={styles.digitalTop}>
                  <span className={styles.digitalTime}>{hhmm}</span>
                  <span className={styles.digitalSec}>:{secStr}</span>
                </div>
                <div className={styles.digitalMeta}>
                  <span>
                    {now.getFullYear()}年{dateLabel} · {weekdayLabel}
                  </span>
                  <span className={styles.greetChip}>{getGreeting(hours)}</span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Widget 2: Desktop App & File Organizer Shelf (Shared WebGL2 Optical Glass Engine synced with Dock) */}
      {config.widgetBarShowAppShelf && (
        <section
          ref={shelfCardRef}
          className={`${styles.card} ${styles.shelfCard} ${glassStyleClass} ${
            useLiveOpticalGlass && shelfGlassReady ? styles.cardLive : ''
          }`}
          onMouseEnter={enterCard}
          onMouseLeave={leaveCard}
          aria-label="桌面应用收纳栏小组件"
          data-testid="widget-app-shelf"
        >
          <div className={styles.cardGlassLayer} aria-hidden="true">
            <LiquidGlassCanvas
              source="widgets"
              active={useLiveOpticalGlass}
              theme={config.theme}
              glassStyle={config.dockGlassStyle}
              glassOpacity={config.glassOpacity}
              refraction={config.dockLiquidRefraction}
              borderRadiusPx={22}
              onLiveReadyChange={setShelfGlassReady}
              className={styles.webglCanvas}
            />
            {(!useLiveOpticalGlass || !shelfGlassReady) && <div className={styles.cardGlassFallback} />}
            <div className={styles.cardGlassRim} />
          </div>

          <div className={styles.shelfInner}>
            <header className={styles.shelfHead}>
            <div className={styles.shelfTabs} role="tablist" aria-label="收纳栏分类">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'shortcuts'}
                className={`${styles.shelfTab} ${tab === 'shortcuts' ? styles.shelfTabActive : ''}`}
                onClick={() => setTab('shortcuts')}
              >
                应用
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'files'}
                className={`${styles.shelfTab} ${tab === 'files' ? styles.shelfTabActive : ''}`}
                onClick={() => setTab('files')}
              >
                文件
              </button>
            </div>

            <div className={styles.shelfTools}>
              <button
                type="button"
                className={`${styles.toolBtn} ${searchOpen ? styles.toolBtnActive : ''}`}
                onClick={() => {
                  const next = !searchOpen;
                  setSearchOpen(next);
                  if (!next) setQuery('');
                  else setTimeout(() => searchRef.current?.focus(), 40);
                }}
                aria-label="搜索桌面应用"
                title="搜索"
              >
                <Search size={12.5} />
              </button>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => loadDesktop(true)}
                aria-label="刷新桌面收纳栏"
                title="刷新"
              >
                <RefreshCw size={12} className={loading ? styles.spin : ''} />
              </button>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => void window.desktopApi?.overlay.openSettings('desktop')}
                aria-label="配置小组件栏"
                title="小组件设置"
              >
                <SlidersHorizontal size={12} />
              </button>
            </div>
          </header>

          {searchOpen && (
            <div className={styles.searchRow}>
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tab === 'shortcuts' ? '搜索桌面应用…' : '搜索桌面文件…'}
                className={styles.searchInput}
                aria-label="搜索桌面收纳项"
              />
              {query && (
                <button
                  type="button"
                  className={styles.searchClear}
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}

          <div className={styles.gridScroll}>
            {loading && !view ? (
              <div className={styles.empty}>正在扫描桌面快捷方式…</div>
            ) : activeItems.length === 0 ? (
              <div className={styles.empty}>
                {query ? '无匹配项' : tab === 'shortcuts' ? '桌面暂无应用快捷方式' : '桌面暂无文件'}
              </div>
            ) : (
              <div className={styles.grid}>
                {activeItems.map((item) => (
                  <button
                    key={item.fullPath}
                    type="button"
                    className={styles.tile}
                    onClick={() => handleOpenItem(item)}
                    onContextMenu={(e) => handleTileContext(e, item)}
                    title={`${item.name}（点击打开 · 右键更多）`}
                  >
                    <span className={styles.iconBox}>
                      <img
                        src={item.iconDataUrl}
                        alt=""
                        className={styles.iconImg}
                        draggable={false}
                      />
                    </span>
                    <span className={styles.tileName}>{item.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

            {toast && <div className={styles.toast}>{toast}</div>}
          </div>
        </section>
      )}

      {tileMenu && (
        <div
          className={styles.contextMenu}
          style={{ left: `${tileMenu.x}px`, top: `${tileMenu.y}px` }}
          role="menu"
          onMouseEnter={() => setInteractive(true)}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => handleOpenItem(tileMenu.item)}
          >
            <ExternalLink size={12.5} />
            <span>打开</span>
          </button>
          {tileMenu.item.kind === 'shortcut' && (
            <>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => void handlePin(tileMenu.item, 'left')}
              >
                <Pin size={12.5} />
                <span>固定到 Dock 左侧</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => void handlePin(tileMenu.item, 'right')}
              >
                <Pin size={12.5} />
                <span>添加到 Dock 右侧</span>
              </button>
            </>
          )}
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => {
              const target = tileMenu.item.fullPath;
              setTileMenu(null);
              void window.desktopApi?.drawer.revealItem(target);
            }}
          >
            <FolderOpen size={12.5} />
            <span>在文件夹中显示</span>
          </button>
        </div>
      )}
    </div>
  );
}

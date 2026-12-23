import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CheckCircle2,
  FolderOpen,
  ImagePlus,
  Info,
  LayoutGrid,
  LayoutPanelTop,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  AccentId,
  AutoLaunchStatus,
  BackgroundTaskItem,
  DockGlassStyle,
  DockIconStyle,
  DockItemView,
  DockRecentLimit,
  DockSize,
  SystemInfo,
  TopbarTextMode,
  TopbarTrayFilterMode,
  WidgetBarClockStyle,
  WidgetBarPosition,
} from '@shared/types';
import { TrafficLights } from '../components/common/TrafficLights';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import { BrandLogo } from '../icons/BrandLogo';
import styles from './SettingsOverlay.module.css';

type SectionId = 'appearance' | 'dock' | 'widgets' | 'desktop' | 'about';

const NAV_ITEMS: Array<{ id: SectionId; label: string; icon: typeof Palette }> = [
  { id: 'appearance', label: '浅色液态玻璃', icon: Palette },
  { id: 'dock', label: '程序坞与右侧区', icon: AppWindow },
  { id: 'widgets', label: '桌面小组件栏', icon: LayoutGrid },
  { id: 'desktop', label: '顶栏与系统', icon: LayoutPanelTop },
  { id: 'about', label: '关于 AuraDesk', icon: Info },
];

const ACCENTS: Array<{ id: AccentId; name: string; color: string }> = [
  { id: 'blue', name: '海蓝', color: '#007aff' },
  { id: 'violet', name: '星紫', color: '#7c3aed' },
  { id: 'emerald', name: '青绿', color: '#10b981' },
  { id: 'amber', name: '琥珀', color: '#f59e0b' },
];

function getInitialSection(): SectionId {
  const s = new URLSearchParams(window.location.search).get('section');
  if (s === 'appearance' || s === 'dock' || s === 'widgets' || s === 'desktop' || s === 'about') {
    return s;
  }
  return 'appearance';
}

export function SettingsOverlay() {
  const { config, updateConfig, resetConfig } = useBeautifierConfig();
  const [section, setSection] = useState<SectionId>(() => getInitialSection());
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [autoLaunchStatus, setAutoLaunchStatus] = useState<AutoLaunchStatus | null>(null);
  const [repairingAutoLaunch, setRepairingAutoLaunch] = useState(false);
  const [dockItems, setDockItems] = useState<DockItemView[]>([]);
  const [bgTasks, setBgTasks] = useState<BackgroundTaskItem[]>([]);
  const [refreshingBg, setRefreshingBg] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const refreshAutoLaunch = useCallback(() => {
    void window.desktopApi?.app.getAutoLaunchStatus().then(setAutoLaunchStatus).catch(() => {});
  }, []);

  const refreshBgTasks = useCallback(() => {
    const api = window.desktopApi;
    if (!api) return;
    setRefreshingBg(true);
    void api.system
      .listBackgroundTasks()
      .then(setBgTasks)
      .catch(() => {})
      .finally(() => setRefreshingBg(false));
  }, []);

  useEffect(() => {
    void window.desktopApi?.app.getInfo().then(setSysInfo);
    refreshAutoLaunch();
    refreshBgTasks();
    const api = window.desktopApi;
    if (!api) return;
    void api.dock.getItems().then(setDockItems);
    const u1 = api.dock.onItemsChange(setDockItems);
    const u2 = api.system.onBackgroundTasksChange(setBgTasks);
    return () => {
      u1();
      u2();
    };
  }, [refreshAutoLaunch, refreshBgTasks]);

  useEffect(() => {
    const timer = window.setTimeout(refreshAutoLaunch, 260);
    return () => window.clearTimeout(timer);
  }, [config.launchAtLogin, refreshAutoLaunch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.desktopApi?.overlay.closeSelf();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const movePinned = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= config.pinnedApps.length) return;
    const ids = config.pinnedApps.map((p) => p.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void window.desktopApi?.dock.reorderPinned(ids);
  };

  const moveRightPinned = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= config.dockRightPinnedApps.length) return;
    const ids = config.dockRightPinnedApps.map((p) => p.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void window.desktopApi?.dock.reorderRightPinned(ids);
  };

  const isAppShownInTopbarTray = (key: string): boolean => {
    const norm = key.toLowerCase();
    if (config.topbarTrayFilterMode === 'only-selected') {
      return config.topbarTraySelectedApps.some((k) => k.toLowerCase() === norm);
    }
    return !config.topbarTrayHiddenApps.some((k) => k.toLowerCase() === norm);
  };

  const toggleTopbarTrayApp = (key: string, nextShown: boolean) => {
    const norm = key.toLowerCase();
    if (config.topbarTrayFilterMode === 'only-selected') {
      const cur = config.topbarTraySelectedApps.map((k) => k.toLowerCase());
      const next = nextShown
        ? cur.includes(norm)
          ? cur
          : [...cur, norm]
        : cur.filter((k) => k !== norm);
      void updateConfig({ topbarTraySelectedApps: next });
    } else {
      const cur = config.topbarTrayHiddenApps.map((k) => k.toLowerCase());
      const next = nextShown
        ? cur.filter((k) => k !== norm)
        : cur.includes(norm)
          ? cur
          : [...cur, norm];
      void updateConfig({ topbarTrayHiddenApps: next });
    }
  };

  const handleRepairAutoLaunch = async () => {
    if (repairingAutoLaunch) return;
    setRepairingAutoLaunch(true);
    try {
      const status = await window.desktopApi?.app.repairAutoLaunch();
      if (status) setAutoLaunchStatus(status);
    } finally {
      setRepairingAutoLaunch(false);
    }
  };

  return (
    <div className={styles.window}>
      <header className={styles.titleBar}>
        <div className={styles.titleLeft}>
          <TrafficLights
            variant="host"
            active={true}
            onClose={() => void window.desktopApi?.overlay.closeSelf()}
            onMinimize={() => void window.desktopApi?.overlay.minimizeSelf()}
            onMaximize={() => undefined}
            labels={{
              close: '关闭设置窗口（后台继续运行）',
              minimize: '最小化设置窗口',
              maximize: '固定窗口尺寸',
            }}
          />
        </div>
        <div className={styles.titleCenter}>
          <BrandLogo width={14} height={14} />
          <span>AuraDesk 控制台</span>
        </div>
        <div className={styles.titleRight} />
      </header>

      <div className={styles.body}>
        <aside className={styles.sidebar} aria-label="设置导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${active ? styles.navItemActive : ''}`}
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        <main className={styles.content}>
          {section === 'appearance' && (
            <div className={styles.pane}>
              <h2 className={styles.heading}>浅色液态玻璃外观</h2>
              <p className={styles.desc}>
                不修改你的系统壁纸，通过 Windows 原生 DWM 亚克力与只读壁纸光学折射呈现清透玻璃质感。
              </p>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>液态玻璃风格</h3>
                <div className={styles.twoCol}>
                  <button
                    type="button"
                    className={`${styles.choiceCard} ${
                      config.theme === 'light' ? styles.choiceSelected : ''
                    }`}
                    onClick={() => void updateConfig({ theme: 'light' })}
                    aria-pressed={config.theme === 'light'}
                    data-testid="settings-theme-light"
                  >
                    <div className={`${styles.themeThumb} ${styles.thumbLight}`} />
                    <span className={styles.choiceLabel}>浅色液态玻璃（推荐）</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.choiceCard} ${
                      config.theme === 'dark' ? styles.choiceSelected : ''
                    }`}
                    onClick={() => void updateConfig({ theme: 'dark' })}
                    aria-pressed={config.theme === 'dark'}
                    data-testid="settings-theme-dark"
                  >
                    <div className={`${styles.themeThumb} ${styles.thumbDark}`} />
                    <span className={styles.choiceLabel}>深色液态玻璃</span>
                  </button>
                </div>
              </section>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>强调色与玻璃通透度</h3>
                <div className={styles.accentRow}>
                  {ACCENTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`${styles.accentPill} ${
                        config.accent === a.id ? styles.accentPillActive : ''
                      }`}
                      onClick={() => void updateConfig({ accent: a.id })}
                      aria-pressed={config.accent === a.id}
                    >
                      <span className={styles.accentDot} style={{ background: a.color }} />
                      <span>{a.name}</span>
                    </button>
                  ))}
                </div>

                <label className={styles.sliderRow}>
                  <span>液态玻璃不透明度（{Math.round(config.glassOpacity * 100)}%）</span>
                  <input
                    type="range"
                    min={0.25}
                    max={0.92}
                    step={0.01}
                    value={config.glassOpacity}
                    onChange={(e) => void updateConfig({ glassOpacity: Number(e.target.value) })}
                    aria-label="液态玻璃不透明度"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>减弱模糊与动态效果</div>
                    <div className={styles.toggleSub}>降低低配核显 GPU 合成开销</div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.reduceMotion}
                    onChange={(e) => void updateConfig({ reduceMotion: e.target.checked })}
                    aria-label="减弱模糊与动态效果"
                  />
                </label>
              </section>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>自定义顶栏左上角图标</h3>
                <div className={styles.brandIconRow}>
                  <div className={styles.brandPreview}>
                    {config.topbarCustomIconDataUrl ? (
                      <img
                        src={config.topbarCustomIconDataUrl}
                        alt="自定义图标预览"
                        className={styles.brandPreviewImg}
                      />
                    ) : (
                      <BrandLogo width={18} height={18} />
                    )}
                  </div>
                  <div className={styles.brandMeta}>
                    <div className={styles.toggleTitle}>支持本地 SVG / PNG 图标</div>
                    <div className={styles.toggleSub}>
                      可自由替换顶部菜单栏最左侧的系统菜单图标
                    </div>
                  </div>
                  <div className={styles.btnGap}>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() => void window.desktopApi?.config.pickBrandIcon()}
                      aria-label="上传本地自定义顶栏图标"
                    >
                      <ImagePlus size={14} />
                      <span>选择图标</span>
                    </button>
                    {config.topbarCustomIconDataUrl && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => void updateConfig({ topbarCustomIconDataUrl: null })}
                        aria-label="恢复默认顶栏图标"
                      >
                        <RotateCcw size={13} />
                        <span>恢复默认</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {section === 'dock' && (
            <div className={styles.pane}>
              <h2 className={styles.heading}>液态玻璃程序坞与右侧区</h2>
              <p className={styles.desc}>
                自由切换水滴晶透/模糊玻璃底座、管理左右两侧固定应用与右侧内置入口。
              </p>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>Dock 背景玻璃样式</h3>
                <div className={styles.twoCol}>
                  {(
                    [
                      {
                        id: 'crystal-drop',
                        title: '超清透水滴晶透（推荐）',
                        sub: '高透明水滴边缘折射，不检测背后亮度、不发白发昏',
                        thumbClass: styles.thumbCrystal,
                      },
                      {
                        id: 'frosted-blur',
                        title: '模糊玻璃（磨砂亚克力）',
                        sub: '柔和宽幅高斯模糊磨砂，融化底层杂乱画面',
                        thumbClass: styles.thumbFrosted,
                      },
                    ] as Array<{
                      id: DockGlassStyle;
                      title: string;
                      sub: string;
                      thumbClass: string;
                    }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`${styles.choiceCard} ${
                        config.dockGlassStyle === opt.id ? styles.choiceSelected : ''
                      }`}
                      onClick={() => void updateConfig({ dockGlassStyle: opt.id })}
                      aria-pressed={config.dockGlassStyle === opt.id}
                      data-testid={`settings-dock-style-${opt.id}`}
                    >
                      <div className={`${styles.themeThumb} ${opt.thumbClass}`} />
                      <span className={styles.choiceLabel}>{opt.title}</span>
                      <span className={styles.choiceSub}>{opt.sub}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className={styles.card}>
                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>显示底部液态玻璃 Dock</div>
                    <div className={styles.toggleSub}>透明点击穿透，定高横展且放大图标破框上浮</div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.showDock}
                    onChange={(e) => void updateConfig({ showDock: e.target.checked })}
                    aria-label="显示底部液态玻璃 Dock"
                  />
                </label>

                <div className={styles.divider} />

                <div className={styles.rowBetween}>
                  <div>
                    <div className={styles.toggleTitle}>Dock 应用图标样式</div>
                    <div className={styles.toggleSub}>
                      智能识别方图全幅铺满，异形图标自动配苹果风超椭圆水晶底板
                    </div>
                  </div>
                  <div className={styles.segmented} role="group" aria-label="Dock 应用图标样式">
                    {(
                      [
                        { id: 'glass-plate', label: '智能超椭圆底板' },
                        { id: 'floating', label: '原图悬浮' },
                      ] as Array<{ id: DockIconStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`${styles.segBtn} ${
                          config.dockIconStyle === opt.id ? styles.segBtnActive : ''
                        }`}
                        onClick={() => void updateConfig({ dockIconStyle: opt.id })}
                        aria-pressed={config.dockIconStyle === opt.id}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.rowBetween}>
                  <span className={styles.toggleTitle}>Dock 图标尺寸</span>
                  <div className={styles.segmented} role="group" aria-label="Dock 图标尺寸">
                    {(['small', 'medium', 'large'] as DockSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        className={`${styles.segBtn} ${
                          config.dockSize === sz ? styles.segBtnActive : ''
                        }`}
                        onClick={() => void updateConfig({ dockSize: sz })}
                        aria-pressed={config.dockSize === sz}
                      >
                        {sz === 'small' ? '小' : sz === 'medium' ? '中' : '大'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.sliderRow}>
                  <div className={styles.rowBetween}>
                    <span className={styles.toggleTitle}>液态玻璃边缘折射强度</span>
                    <span className={styles.toggleSub}>
                      {Math.round((config.dockLiquidRefraction ?? 0.75) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.dockLiquidRefraction ?? 0.75}
                    onChange={(e) =>
                      void updateConfig({ dockLiquidRefraction: Number(e.target.value) })
                    }
                    aria-label="液态玻璃边缘折射强度"
                  />
                </div>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>Dock 截屏兼容 / 省电模式</div>
                    <div className={styles.toggleSub}>
                      默认关闭（WebGL2 实时真折射）；微信截图或 OBS 录屏需拍到 Dock 时开启
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={Boolean(config.dockScreenshotCompat)}
                    onChange={(e) =>
                      void updateConfig({ dockScreenshotCompat: e.target.checked })
                    }
                    aria-label="Dock 截屏兼容模式"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>连续波浪放大效果</div>
                    <div className={styles.toggleSub}>鼠标滑过程序坞时平滑放大并横向延展底座</div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.dockMagnification}
                    onChange={(e) => void updateConfig({ dockMagnification: e.target.checked })}
                    aria-label="连续波浪放大效果"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>分界线间显示最近使用的未固定应用</div>
                    <div className={styles.toggleSub}>
                      仿原生 macOS 中间分区，按最近活跃顺序自动更新，避免程序坞过长
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.dockShowUnpinnedRunning}
                    onChange={(e) =>
                      void updateConfig({ dockShowUnpinnedRunning: e.target.checked })
                    }
                    aria-label="分界线间显示最近使用的未固定应用"
                  />
                </label>

                {config.dockShowUnpinnedRunning && (
                  <div className={styles.rowBetween}>
                    <div>
                      <div className={styles.toggleTitle}>中间分区最多显示数量</div>
                      <div className={styles.toggleSub}>
                        原生 macOS 默认 3 个；关闭或切出后按最近活跃自动补位
                      </div>
                    </div>
                    <div className={styles.segmented} role="group" aria-label="中间分区最多显示数量">
                      {(
                        [
                          { id: 3, label: '3 个 (推荐)' },
                          { id: 5, label: '5 个' },
                          { id: 0, label: '全部' },
                        ] as Array<{ id: DockRecentLimit; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`${styles.segBtn} ${
                            config.dockRecentLimit === opt.id ? styles.segBtnActive : ''
                          }`}
                          onClick={() => void updateConfig({ dockRecentLimit: opt.id })}
                          aria-pressed={config.dockRecentLimit === opt.id}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>Dock 显示「开始菜单」按钮</div>
                    <div className={styles.toggleSub}>
                      位于程序坞最左侧，点击效果等同于按下键盘 Win 键
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.showStartMenuInDock}
                    onChange={(e) => void updateConfig({ showStartMenuInDock: e.target.checked })}
                    aria-label="Dock 显示开始菜单按钮"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>Dock 显示「桌面快捷收纳栏」</div>
                    <div className={styles.toggleSub}>
                      自动识别并收纳用户桌面与公共桌面的快捷方式与文件，支持搜索与右键固定
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.showDesktopDrawerInDock}
                    onChange={(e) =>
                      void updateConfig({ showDesktopDrawerInDock: e.target.checked })
                    }
                    aria-label="Dock 显示桌面快捷收纳栏"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>程序坞自动隐藏</div>
                    <div className={styles.toggleSub}>平时隐藏，鼠标移至屏幕底边自动唤出</div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.dockAutoHide}
                    onChange={(e) => void updateConfig({ dockAutoHide: e.target.checked })}
                    aria-label="程序坞自动隐藏"
                  />
                </label>
              </section>

              <section className={styles.card}>
                <div className={styles.rowBetween}>
                  <div>
                    <h3 className={styles.sectionTitle}>右侧文件夹栈目录</h3>
                    <div className={styles.toggleSub}>
                      当前：{config.dockFolderPath || 'Windows 默认「下载」目录'}
                    </div>
                  </div>
                  <div className={styles.btnGap}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => void window.desktopApi?.config.pickStackFolder()}
                      aria-label="更改文件夹栈目录"
                    >
                      <FolderOpen size={14} />
                      <span>更改目录</span>
                    </button>
                    {config.dockFolderPath && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => void updateConfig({ dockFolderPath: '' })}
                        aria-label="恢复默认下载目录"
                      >
                        恢复下载
                      </button>
                    )}
                  </div>
                </div>
              </section>

              <section className={styles.card}>
                <div className={styles.rowBetween}>
                  <div>
                    <h3 className={styles.sectionTitle}>
                      已固定本机软件与自定义图标（{config.pinnedApps.length}）
                    </h3>
                    <div className={styles.toggleSub}>
                      在此或底部 Dock 右键任意图标即可自定义替换
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => void window.desktopApi?.dock.pickAppDialog()}
                    aria-label="添加本机软件到程序坞"
                    title="支持 .exe / .lnk / .bat / .cmd"
                  >
                    <Plus size={14} />
                    <span>添加软件</span>
                  </button>
                </div>

                <div className={styles.pinnedList}>
                  {config.pinnedApps.length === 0 ? (
                    <div className={styles.emptyHint}>暂无固定软件，点击右上角添加</div>
                  ) : (
                    config.pinnedApps.map((app, idx) => {
                      const matched = dockItems.find(
                        (d) =>
                          d.pinnedId === app.id ||
                          d.exePath.toLowerCase() === app.exePath.toLowerCase()
                      );
                      const iconKey = matched?.key ?? app.exePath.toLowerCase();
                      const hasCustom =
                        Boolean(matched?.hasCustomIcon) ||
                        Boolean(config.customDockIcons?.[iconKey]);
                      return (
                        <div key={app.id} className={styles.pinnedRow}>
                          <div className={styles.pinnedLeft}>
                            <div className={styles.pinnedThumb}>
                              {matched?.iconDataUrl ? (
                                <img
                                  src={matched.iconDataUrl}
                                  alt=""
                                  className={styles.pinnedThumbImg}
                                  draggable={false}
                                />
                              ) : (
                                <AppWindow size={15} />
                              )}
                            </div>
                            <div className={styles.pinnedMeta}>
                              <span className={styles.pinnedName}>
                                {app.name}
                                {hasCustom && <span className={styles.customTag}>自定义图标</span>}
                              </span>
                              <span className={styles.pinnedPath}>{app.exePath}</span>
                            </div>
                          </div>
                          <div className={styles.pinnedActions}>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              onClick={() => void window.desktopApi?.dock.pickCustomIcon(iconKey)}
                              aria-label={`自定义 ${app.name} 图标`}
                              title="自定义应用图标 (PNG / SVG / ICO / WebP)"
                            >
                              <ImagePlus size={13} />
                            </button>
                            {hasCustom && (
                              <button
                                type="button"
                                className={styles.miniIconBtn}
                                onClick={() =>
                                  void window.desktopApi?.dock.resetCustomIcon(iconKey)
                                }
                                aria-label={`恢复 ${app.name} 默认图标`}
                                title="恢复默认图标"
                              >
                                <RotateCcw size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              disabled={idx === 0}
                              onClick={() => movePinned(idx, -1)}
                              aria-label={`上移 ${app.name}`}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              disabled={idx === config.pinnedApps.length - 1}
                              onClick={() => movePinned(idx, 1)}
                              aria-label={`下移 ${app.name}`}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              onClick={() =>
                                void window.desktopApi?.dock.movePinnedSection(app.id, 'right')
                              }
                              aria-label={`将 ${app.name} 移至右侧区`}
                              title="移至 Dock 右侧区"
                            >
                              <ArrowLeftRight size={13} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.miniIconBtn} ${styles.miniDanger}`}
                              onClick={() => void window.desktopApi?.dock.unpinApp(app.id)}
                              aria-label={`移除 ${app.name}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              <section className={styles.card} data-testid="settings-dock-right-card">
                <div className={styles.rowBetween}>
                  <div>
                    <h3 className={styles.sectionTitle}>
                      Dock 右侧区自定义应用（{config.dockRightPinnedApps.length}）
                    </h3>
                    <div className={styles.toggleSub}>
                      位于右侧分割线右边，可自由添加、删除、排序软件，也可在 Dock 右键操作
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => void window.desktopApi?.dock.pickRightAppDialog()}
                    aria-label="添加应用到 Dock 右侧区"
                    data-testid="settings-add-right-app-btn"
                  >
                    <Plus size={14} />
                    <span>添加到右侧区</span>
                  </button>
                </div>

                <div className={styles.pinnedList}>
                  {config.dockRightPinnedApps.length === 0 ? (
                    <div className={styles.emptyHint}>
                      右侧区暂未添加自定义软件，点击右上角「添加到右侧区」或右键 Dock 图标移入
                    </div>
                  ) : (
                    config.dockRightPinnedApps.map((app, idx) => {
                      const matched = dockItems.find(
                        (d) =>
                          d.section === 'right' &&
                          (d.pinnedId === app.id ||
                            d.exePath.toLowerCase() === app.exePath.toLowerCase())
                      );
                      const iconKey = matched?.key ?? app.exePath.toLowerCase();
                      const hasCustom =
                        Boolean(matched?.hasCustomIcon) ||
                        Boolean(config.customDockIcons?.[iconKey]);
                      return (
                        <div key={app.id} className={styles.pinnedRow}>
                          <div className={styles.pinnedLeft}>
                            <div className={styles.pinnedThumb}>
                              {matched?.iconDataUrl ? (
                                <img
                                  src={matched.iconDataUrl}
                                  alt=""
                                  className={styles.pinnedThumbImg}
                                  draggable={false}
                                />
                              ) : (
                                <AppWindow size={15} />
                              )}
                            </div>
                            <div className={styles.pinnedMeta}>
                              <span className={styles.pinnedName}>
                                {app.name}
                                {hasCustom && <span className={styles.customTag}>自定义图标</span>}
                              </span>
                              <span className={styles.pinnedPath}>{app.exePath}</span>
                            </div>
                          </div>
                          <div className={styles.pinnedActions}>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              onClick={() => void window.desktopApi?.dock.pickCustomIcon(iconKey)}
                              aria-label={`自定义 ${app.name} 图标`}
                              title="自定义应用图标"
                            >
                              <ImagePlus size={13} />
                            </button>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              disabled={idx === 0}
                              onClick={() => moveRightPinned(idx, -1)}
                              aria-label={`上移 ${app.name}`}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              disabled={idx === config.dockRightPinnedApps.length - 1}
                              onClick={() => moveRightPinned(idx, 1)}
                              aria-label={`下移 ${app.name}`}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              className={styles.miniIconBtn}
                              onClick={() =>
                                void window.desktopApi?.dock.movePinnedSection(app.id, 'left')
                              }
                              aria-label={`将 ${app.name} 移至左侧区`}
                              title="移至 Dock 左侧区"
                            >
                              <ArrowLeftRight size={13} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.miniIconBtn} ${styles.miniDanger}`}
                              onClick={() => void window.desktopApi?.dock.unpinRightApp(app.id)}
                              aria-label={`从右侧区移除 ${app.name}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className={styles.divider} />

                <div>
                  <div className={styles.toggleTitle}>右侧区内置功能图标显示</div>
                  <div className={styles.toggleSub}>可按需保留或隐藏右侧默认工具入口</div>
                </div>
                <div className={styles.checkGrid}>
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={config.showDesktopDrawerInDock}
                      onChange={(e) =>
                        void updateConfig({ showDesktopDrawerInDock: e.target.checked })
                      }
                    />
                    <span>桌面收纳栏</span>
                  </label>
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={config.showFolderStackInDock}
                      onChange={(e) =>
                        void updateConfig({ showFolderStackInDock: e.target.checked })
                      }
                    />
                    <span>快捷文件夹栈</span>
                  </label>
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={config.showWinSettingsInDock}
                      onChange={(e) =>
                        void updateConfig({ showWinSettingsInDock: e.target.checked })
                      }
                    />
                    <span>Windows 系统设置</span>
                  </label>
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={config.showConsoleInDock}
                      onChange={(e) => void updateConfig({ showConsoleInDock: e.target.checked })}
                    />
                    <span>AuraDesk 控制台</span>
                  </label>
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={config.showTrashInDock}
                      onChange={(e) => void updateConfig({ showTrashInDock: e.target.checked })}
                    />
                    <span>废纸篓</span>
                  </label>
                </div>
              </section>
            </div>
          )}

          {section === 'widgets' && (
            <div className={styles.pane} data-testid="settings-widgets-pane">
              <h2 className={styles.heading}>桌面小组件栏</h2>
              <p className={styles.desc}>
                在桌面边缘常驻精致的时钟与桌面 App 收纳栏，自动同步底部 Dock 的 WebGL2 实时真玻璃质感，默认贴合桌面底层、不遮挡办公窗口。
              </p>

              <section className={styles.card}>
                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>开启桌面小组件栏</div>
                    <div className={styles.toggleSub}>
                      支持同时或单独显示时钟小组件与桌面应用/文件收纳栏
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.showWidgetBar}
                    onChange={(e) => void updateConfig({ showWidgetBar: e.target.checked })}
                    aria-label="开启桌面小组件栏"
                  />
                </label>

                <div className={styles.divider} />

                <div className={styles.rowBetween}>
                  <div>
                    <div className={styles.toggleTitle}>小组件栏停靠位置</div>
                    <div className={styles.toggleSub}>选择贴靠屏幕左侧或右侧边缘</div>
                  </div>
                  <div className={styles.segmented} role="group" aria-label="小组件栏停靠位置">
                    {(
                      [
                        { id: 'left', label: '屏幕左侧' },
                        { id: 'right', label: '屏幕右侧' },
                      ] as Array<{ id: WidgetBarPosition; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`${styles.segBtn} ${
                          config.widgetBarPosition === opt.id ? styles.segBtnActive : ''
                        }`}
                        onClick={() => void updateConfig({ widgetBarPosition: opt.id })}
                        aria-pressed={config.widgetBarPosition === opt.id}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>小组件栏置顶悬浮</div>
                    <div className={styles.toggleSub}>
                      默认关闭（贴合桌面底层，打开浏览器/软件时自动退后不遮挡）
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.widgetBarAlwaysOnTop}
                    onChange={(e) => void updateConfig({ widgetBarAlwaysOnTop: e.target.checked })}
                    aria-label="小组件栏置顶悬浮"
                  />
                </label>
              </section>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>小组件模块内容</h3>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>时钟小组件</div>
                    <div className={styles.toggleSub}>显示当前时间、日期与问候，卡片右上角也可一键切换表盘</div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.widgetBarShowClock}
                    onChange={(e) => void updateConfig({ widgetBarShowClock: e.target.checked })}
                    aria-label="显示时钟小组件"
                  />
                </label>

                {config.widgetBarShowClock && (
                  <div className={styles.rowBetween}>
                    <span className={styles.toggleTitle}>时钟样式</span>
                    <div className={styles.segmented} role="group" aria-label="时钟样式">
                      {(
                        [
                          { id: 'analog', label: '指针表盘 + 数字' },
                          { id: 'digital', label: '大号数字时钟' },
                        ] as Array<{ id: WidgetBarClockStyle; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`${styles.segBtn} ${
                            config.widgetBarClockStyle === opt.id ? styles.segBtnActive : ''
                          }`}
                          onClick={() => void updateConfig({ widgetBarClockStyle: opt.id })}
                          aria-pressed={config.widgetBarClockStyle === opt.id}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.divider} />

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>App 收纳栏小组件</div>
                    <div className={styles.toggleSub}>
                      自动识别桌面快捷方式与文件，支持实时搜索、一键启动及右键固定到 Dock 左右区
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.widgetBarShowAppShelf}
                    onChange={(e) => void updateConfig({ widgetBarShowAppShelf: e.target.checked })}
                    aria-label="显示 App 收纳栏小组件"
                  />
                </label>
              </section>
            </div>
          )}

          {section === 'desktop' && (
            <div className={styles.pane}>
              <h2 className={styles.heading}>顶栏、全屏避让与系统集成</h2>
              <p className={styles.desc}>管理 28px 顶部菜单栏样式、防遮挡工作区、托盘图标与系统集成。</p>

              <section className={styles.card}>
                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>显示顶部菜单栏</div>
                    <div className={styles.toggleSub}>
                      原生风格菜单栏；右侧集成后台任务管理、Windows 系统搜索、控制中心与小组件中心
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.showTopBar}
                    onChange={(e) => void updateConfig({ showTopBar: e.target.checked })}
                    aria-label="显示顶部菜单栏"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>顶栏防遮挡：为顶部菜单栏预留工作区（推荐）</div>
                    <div className={styles.toggleSub}>
                      通过 Windows 原生 AppBar 预留顶部 28px，WPS / 浏览器 / 资源管理器最大化时不再被顶栏挡住标签页与缩小/关闭按钮
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.topbarReserveSpace}
                    onChange={(e) => void updateConfig({ topbarReserveSpace: e.target.checked })}
                    aria-label="顶栏防遮挡：为顶部菜单栏预留工作区"
                    data-testid="settings-topbar-reserve-space"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>顶部菜单栏自动隐藏</div>
                    <div className={styles.toggleSub}>
                      开启后顶栏收起不占空间，鼠标移至屏幕顶部边缘自动滑出（中段空白区域始终支持鼠标穿透拖动窗口）
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.topbarAutoHide}
                    onChange={(e) => void updateConfig({ topbarAutoHide: e.target.checked })}
                    aria-label="顶部菜单栏自动隐藏"
                    data-testid="settings-topbar-autohide"
                  />
                </label>

                <div className={styles.divider} />

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>顶栏全透明无底框模式</div>
                    <div className={styles.toggleSub}>
                      关闭为默认「极薄浅白液态玻璃条」；开启后为全透明悬浮文字并按壁纸亮度自动反色
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.topbarTransparent}
                    onChange={(e) => void updateConfig({ topbarTransparent: e.target.checked })}
                    aria-label="顶栏全透明无底框模式"
                  />
                </label>

                {config.topbarTransparent && (
                  <div className={styles.rowBetween}>
                    <div>
                      <div className={styles.toggleTitle}>全透明顶栏文字颜色</div>
                      <div className={styles.toggleSub}>
                        若使用动态壁纸，可手动指定「浅白字」或「深黑字」确保清晰可见
                      </div>
                    </div>
                    <div className={styles.segmented} role="group" aria-label="全透明顶栏文字颜色">
                      {(
                        [
                          { id: 'auto', label: '自动' },
                          { id: 'light', label: '浅白字' },
                          { id: 'dark', label: '深黑字' },
                        ] as Array<{ id: TopbarTextMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`${styles.segBtn} ${
                            config.topbarTextMode === opt.id ? styles.segBtnActive : ''
                          }`}
                          onClick={() => void updateConfig({ topbarTextMode: opt.id })}
                          aria-pressed={config.topbarTextMode === opt.id}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>顶栏电池图标旁显示百分比</div>
                    <div className={styles.toggleSub}>点击顶栏电池图标也可快速切换</div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.showBatteryPercent}
                    onChange={(e) => void updateConfig({ showBatteryPercent: e.target.checked })}
                    aria-label="顶栏电池图标旁显示百分比"
                  />
                </label>
              </section>

              <section className={styles.card} data-testid="settings-topbar-tray-card">
                <div className={styles.rowBetween}>
                  <div>
                    <h3 className={styles.sectionTitle}>顶栏右上角运行应用托盘</h3>
                    <div className={styles.toggleSub}>
                      类似 Windows 右下角托盘，在顶栏右上角显示运行中与后台应用小图标，点击可唤起或直接关闭
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.topbarTrayEnabled}
                    onChange={(e) => void updateConfig({ topbarTrayEnabled: e.target.checked })}
                    aria-label="顶栏右上角显示运行中应用小图标"
                  />
                </div>

                {config.topbarTrayEnabled && (
                  <>
                    <div className={styles.divider} />

                    <div className={styles.rowBetween}>
                      <div>
                        <div className={styles.toggleTitle}>显示筛选规则</div>
                        <div className={styles.toggleSub}>选择默认全显或仅展示你勾选的应用</div>
                      </div>
                      <div className={styles.segmented} role="group" aria-label="顶栏托盘筛选规则">
                        {(
                          [
                            { id: 'all-except-hidden', label: '显示全部' },
                            { id: 'only-selected', label: '仅显示勾选' },
                          ] as Array<{ id: TopbarTrayFilterMode; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            className={`${styles.segBtn} ${
                              config.topbarTrayFilterMode === opt.id ? styles.segBtnActive : ''
                            }`}
                            onClick={() => void updateConfig({ topbarTrayFilterMode: opt.id })}
                            aria-pressed={config.topbarTrayFilterMode === opt.id}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.rowBetween}>
                      <span className={styles.toggleTitle}>顶栏最多显示图标数</span>
                      <div className={styles.segmented} role="group" aria-label="顶栏最多显示图标数">
                        {[6, 8, 12].map((cap) => (
                          <button
                            key={cap}
                            type="button"
                            className={`${styles.segBtn} ${
                              config.topbarTrayMaxIcons === cap ? styles.segBtnActive : ''
                            }`}
                            onClick={() => void updateConfig({ topbarTrayMaxIcons: cap })}
                            aria-pressed={config.topbarTrayMaxIcons === cap}
                          >
                            {cap} 个
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.rowBetween}>
                      <span className={styles.toggleSub}>
                        当前检测到 {bgTasks.length} 个运行中/后台应用（勾选即在顶栏右上角显示）
                      </span>
                      <div className={styles.btnGap}>
                        {config.topbarTrayFilterMode === 'only-selected' && bgTasks.length > 0 && (
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={() =>
                              void updateConfig({
                                topbarTraySelectedApps: bgTasks.map((t) => t.key.toLowerCase()),
                              })
                            }
                          >
                            全部勾选
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={refreshBgTasks}
                          aria-label="刷新运行中应用列表"
                        >
                          <RefreshCw size={12.5} className={refreshingBg ? styles.spin : ''} />
                          <span>刷新</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.trayAppList}>
                      {bgTasks.length === 0 ? (
                        <div className={styles.emptyHint}>暂未检测到运行中的用户应用</div>
                      ) : (
                        bgTasks.map((task) => {
                          const shown = isAppShownInTopbarTray(task.key);
                          return (
                            <label key={task.key} className={styles.trayAppRow}>
                              <div className={styles.pinnedLeft}>
                                <div className={styles.pinnedThumb}>
                                  <img
                                    src={task.iconDataUrl}
                                    alt=""
                                    className={styles.pinnedThumbImg}
                                    draggable={false}
                                  />
                                </div>
                                <div className={styles.pinnedMeta}>
                                  <span className={styles.pinnedName}>
                                    {task.name}
                                    <span className={styles.customTag}>
                                      {task.hasVisibleWindow ? '窗口' : '后台'}
                                    </span>
                                  </span>
                                  <span className={styles.pinnedPath}>{task.exePath}</span>
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                className={styles.switch}
                                checked={shown}
                                onChange={(e) => toggleTopbarTrayApp(task.key, e.target.checked)}
                                aria-label={`在顶栏显示 ${task.name}`}
                              />
                            </label>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </section>

              <section className={styles.card}>
                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>全屏 / 无边框游戏自动隐藏并释放顶栏工作区</div>
                    <div className={styles.toggleSub}>
                      自动识别 D3D 全屏与无边框全屏游戏，瞬间释放顶部 AppBar 工作区并纠正画面偏移，退出后自动恢复
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.autoHideInFullscreen}
                    onChange={(e) => void updateConfig({ autoHideInFullscreen: e.target.checked })}
                    aria-label="全屏与无边框游戏自动隐藏并释放顶栏工作区"
                  />
                </label>

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>游戏模式（全局快捷键 Ctrl+Alt+G）</div>
                    <div className={styles.toggleSub}>
                      打游戏前一键暂停顶栏工作区预留与所有覆盖层，确保游戏原生对齐与零开销；再次按 Ctrl+Alt+G 或在托盘中关闭恢复
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.gameMode}
                    onChange={(e) => void updateConfig({ gameMode: e.target.checked })}
                    aria-label="游戏模式"
                    data-testid="settings-game-mode"
                  />
                </label>

                <div className={styles.divider} />

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>隐藏 Windows 原生任务栏</div>
                    <div className={styles.toggleSub}>
                      关闭时 Dock 自动避让底部任务栏；开启后隐藏原生任务栏并使 Dock 贴齐屏幕底边，退出自动安全恢复
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.hideWindowsTaskbar}
                    onChange={(e) => void updateConfig({ hideWindowsTaskbar: e.target.checked })}
                    aria-label="隐藏 Windows 原生任务栏"
                  />
                </label>

                {config.hideWindowsTaskbar && (
                  <div className={styles.warnBanner}>
                    <AlertTriangle size={14} />
                    <span>可随时在控制中心或托盘右键恢复 Windows 原生任务栏。</span>
                  </div>
                )}

                <div className={styles.divider} />

                <label className={styles.toggleRow}>
                  <div>
                    <div className={styles.toggleTitle}>开机自动启动 AuraDesk</div>
                    <div className={styles.toggleSub}>
                      登录 Windows 后自动启动（已兼容便携版 Portable 与安装版真实路径）
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.switch}
                    checked={config.launchAtLogin}
                    onChange={(e) => void updateConfig({ launchAtLogin: e.target.checked })}
                    aria-label="开机自动启动 AuraDesk"
                  />
                </label>

                {config.launchAtLogin && autoLaunchStatus && (
                  <div
                    className={
                      autoLaunchStatus.healthy ? styles.okBanner : styles.warnBanner
                    }
                    data-testid="settings-autolaunch-status"
                  >
                    {autoLaunchStatus.healthy ? (
                      <CheckCircle2 size={14} className={styles.bannerIcon} />
                    ) : (
                      <AlertTriangle size={14} className={styles.bannerIcon} />
                    )}
                    <span className={styles.bannerText}>{autoLaunchStatus.message}</span>
                    {!autoLaunchStatus.healthy && autoLaunchStatus.isPackaged && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        disabled={repairingAutoLaunch}
                        onClick={() => void handleRepairAutoLaunch()}
                      >
                        <Wrench size={12.5} />
                        <span>{repairingAutoLaunch ? '修复中…' : '立即修复'}</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}

          {section === 'about' && (
            <div className={styles.pane}>
              <div className={styles.aboutHero}>
                <div className={styles.aboutEmblem}>
                  <BrandLogo width={30} height={30} />
                </div>
                <div>
                  <h2 className={styles.heading}>
                    AuraDesk Liquid Glass{' '}
                    <span className={styles.verBadge}>v{sysInfo?.appVersion ?? '3.0.0'}</span>
                  </h2>
                  <p className={styles.desc}>Windows 10/11 浅色液态玻璃桌面美化套件</p>
                </div>
              </div>

              <section className={styles.card}>
                <div className={styles.noticeRow}>
                  <ShieldCheck size={16} className={styles.accentIcon} />
                  <p className={styles.noticeText}>
                    AuraDesk 为独立原创桌面美化工具，默认内置图标均为原创矢量绘制或开源 Lucide
                    图标，100% 离线运行、不修改你的桌面壁纸、不收集任何隐私数据。
                  </p>
                </div>
              </section>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>运行环境</h3>
                <dl className={styles.infoList}>
                  <div className={styles.infoRow}>
                    <dt>Win32 原生桥接</dt>
                    <dd>{sysInfo?.win32Available ? '已连接（koffi + DWM Acrylic）' : '未启用'}</dd>
                  </div>
                  <div className={styles.infoRow}>
                    <dt>Electron / Chromium</dt>
                    <dd>{sysInfo ? `${sysInfo.electron} / ${sysInfo.chrome}` : '--'}</dd>
                  </div>
                  <div className={styles.infoRow}>
                    <dt>本地配置目录</dt>
                    <dd className={styles.mono} data-selectable="true">
                      {sysInfo?.userDataPath ?? '--'}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className={styles.card}>
                <h3 className={styles.sectionTitle}>恢复默认配置</h3>
                {!confirmReset ? (
                  <button
                    type="button"
                    className={styles.dangerOutlineBtn}
                    onClick={() => setConfirmReset(true)}
                  >
                    <RefreshCw size={14} />
                    <span>重置全部美化设置与固定应用</span>
                  </button>
                ) : (
                  <div className={styles.rowBetween}>
                    <span className={styles.toggleSub}>确认恢复 v3.0 浅色液态玻璃出厂配置？</span>
                    <div className={styles.btnGap}>
                      <button
                        type="button"
                        className={styles.dangerSolidBtn}
                        onClick={() => {
                          void resetConfig();
                          setConfirmReset(false);
                        }}
                      >
                        确认重置
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => setConfirmReset(false)}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

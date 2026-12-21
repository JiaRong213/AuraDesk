import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BatteryCharging,
  Bluetooth,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  Headphones,
  LayoutGrid,
  MemoryStick,
  Mic,
  MicOff,
  Monitor,
  Moon,
  Network,
  PanelBottom,
  Play,
  RefreshCw,
  Scissors,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  SunMedium,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { createInitialTelemetry } from '@shared/defaults';
import type { AudioEndpointDevice, ControlHubState, SystemTelemetry } from '@shared/types';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import styles from './ControlCenterOverlay.module.css';

type PanelView = 'main' | 'audio';

function createInitialHub(): ControlHubState {
  return {
    volume: { level: 50, muted: false, available: false },
    mic: { level: 100, muted: false, available: false },
    brightness: { level: 100, available: false },
    outputs: [],
    inputs: [],
  };
}

function renderOutputDeviceIcon(name: string) {
  const low = name.toLowerCase();
  if (
    low.includes('耳机') ||
    low.includes('headphone') ||
    low.includes('headset') ||
    low.includes('airpods') ||
    low.includes('earbud') ||
    low.includes('wireless')
  ) {
    return <Headphones size={14} />;
  }
  if (
    low.includes('nvidia') ||
    low.includes('hdmi') ||
    low.includes('display') ||
    low.includes('monitor') ||
    low.includes('amd high')
  ) {
    return <Monitor size={14} />;
  }
  return <Volume2 size={14} />;
}

export function ControlCenterOverlay() {
  const { config, updateConfig } = useBeautifierConfig();
  const [view, setView] = useState<PanelView>('main');
  const [telemetry, setTelemetry] = useState<SystemTelemetry>(() => createInitialTelemetry());
  const [hub, setHub] = useState<ControlHubState>(() => createInitialHub());
  const [volumeDraft, setVolumeDraft] = useState<number>(50);
  const [micDraft, setMicDraft] = useState<number>(100);
  const [brightnessDraft, setBrightnessDraft] = useState<number>(100);
  const [hubLoading, setHubLoading] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const briTimerRef = useRef<number | null>(null);

  const applyHub = useCallback((next: ControlHubState) => {
    setHub(next);
    if (next.volume.available) setVolumeDraft(next.volume.level);
    if (next.mic.available) setMicDraft(next.mic.level);
    if (next.brightness.available) setBrightnessDraft(next.brightness.level);
  }, []);

  const refreshHub = useCallback(async () => {
    const api = window.desktopApi;
    if (!api) return;
    setHubLoading(true);
    try {
      const next = await api.system.getControlHub();
      applyHub(next);
    } finally {
      setHubLoading(false);
    }
  }, [applyHub]);

  useEffect(() => {
    const api = window.desktopApi;
    if (!api) return;
    void api.system.getTelemetry().then((t) => {
      setTelemetry(t);
      setVolumeDraft(t.volume.level);
    });
    void refreshHub();
    const unsub = api.system.onTelemetryChange((t) => {
      setTelemetry(t);
      setVolumeDraft(t.volume.level);
    });
    const onFocus = () => void refreshHub();
    const onBlur = () => setView('main');
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      if (briTimerRef.current !== null) window.clearTimeout(briTimerRef.current);
    };
  }, [refreshHub]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (view !== 'main') setView('main');
        else void window.desktopApi?.overlay.closeSelf();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  const activeOutput: AudioEndpointDevice | undefined = useMemo(
    () => hub.outputs.find((d) => d.isDefault) ?? hub.outputs[0],
    [hub.outputs]
  );

  const activeInput: AudioEndpointDevice | undefined = useMemo(
    () => hub.inputs.find((d) => d.isDefault) ?? hub.inputs[0],
    [hub.inputs]
  );

  const handleVolumeChange = (val: number) => {
    setVolumeDraft(val);
    void window.desktopApi?.system.setVolume(val);
  };

  const handleMicChange = (val: number) => {
    setMicDraft(val);
    void window.desktopApi?.system.setMicVolume(val).then(applyHub);
  };

  const handleBrightnessChange = (val: number) => {
    setBrightnessDraft(val);
    if (briTimerRef.current !== null) window.clearTimeout(briTimerRef.current);
    briTimerRef.current = window.setTimeout(() => {
      void window.desktopApi?.system.setBrightness(val).then(applyHub);
      briTimerRef.current = null;
    }, 45);
  };

  const handleSwitchOutput = async (deviceId: string) => {
    if (switchingId) return;
    setSwitchingId(deviceId);
    try {
      const next = await window.desktopApi?.system.setAudioOutput(deviceId);
      if (next) applyHub(next);
    } finally {
      setSwitchingId(null);
    }
  };

  const handleSwitchInput = async (deviceId: string) => {
    if (switchingId) return;
    setSwitchingId(deviceId);
    try {
      const next = await window.desktopApi?.system.setAudioInput(deviceId);
      if (next) applyHub(next);
    } finally {
      setSwitchingId(null);
    }
  };

  const isVolMuted = hub.volume.available ? hub.volume.muted : telemetry.volume.muted;

  if (view === 'audio') {
    return (
      <div
        className={styles.panel}
        role="dialog"
        aria-label="声音与麦克风设备切换"
        data-testid="cc-audio-panel"
      >
        <header className={styles.subHeader}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={() => setView('main')}
            aria-label="返回控制中心"
            data-testid="cc-audio-back"
          >
            <ChevronLeft size={14} />
            <span>返回</span>
          </button>
          <span className={styles.subTitle}>扬声器与麦克风</span>
          <div className={styles.subActions}>
            <button
              type="button"
              className={styles.subIconBtn}
              onClick={() => void refreshHub()}
              aria-label="刷新音频设备"
              title="刷新音频设备"
            >
              <RefreshCw size={12.5} className={hubLoading ? styles.spin : ''} />
            </button>
            <button
              type="button"
              className={styles.subPillBtn}
              onClick={() => void window.desktopApi?.system.openWinSettings('mixer')}
              aria-label="打开 Windows 音量合成器"
            >
              混音器
            </button>
          </div>
        </header>

        {/* Playback / Speaker Output Devices */}
        <section className={`${styles.glassTile} ${styles.deviceCard}`}>
          <div className={styles.deviceHead}>
            <span className={styles.sliderTitle}>输出设备（扬声器 / 耳机）</span>
            <span className={styles.deviceCount}>{hub.outputs.length}</span>
          </div>
          <div className={styles.deviceList} role="radiogroup" aria-label="音频输出设备">
            {hub.outputs.length === 0 ? (
              <div className={styles.deviceEmpty}>未检测到可用输出设备</div>
            ) : (
              hub.outputs.map((dev) => (
                <button
                  key={dev.id}
                  type="button"
                  role="radio"
                  aria-checked={dev.isDefault}
                  disabled={switchingId === dev.id}
                  className={`${styles.deviceRow} ${dev.isDefault ? styles.deviceRowActive : ''}`}
                  onClick={() => void handleSwitchOutput(dev.id)}
                  data-testid="cc-output-item"
                >
                  <span
                    className={`${styles.deviceIcon} ${dev.isDefault ? styles.circleActive : ''}`}
                  >
                    {renderOutputDeviceIcon(dev.name)}
                  </span>
                  <span className={styles.deviceName} title={dev.name}>
                    {dev.name}
                  </span>
                  {dev.isDefault && <Check size={14} className={styles.deviceCheck} />}
                </button>
              ))
            )}
          </div>
        </section>

        {/* Capture / Microphone Input Devices */}
        <section className={`${styles.glassTile} ${styles.deviceCard}`}>
          <div className={styles.deviceHead}>
            <span className={styles.sliderTitle}>输入设备（麦克风）</span>
            <span className={styles.deviceCount}>{hub.inputs.length}</span>
          </div>
          <div className={styles.deviceListSmall} role="radiogroup" aria-label="麦克风输入设备">
            {hub.inputs.length === 0 ? (
              <div className={styles.deviceEmpty}>未检测到可用麦克风</div>
            ) : (
              hub.inputs.map((dev) => (
                <button
                  key={dev.id}
                  type="button"
                  role="radio"
                  aria-checked={dev.isDefault}
                  disabled={switchingId === dev.id}
                  className={`${styles.deviceRow} ${dev.isDefault ? styles.deviceRowActive : ''}`}
                  onClick={() => void handleSwitchInput(dev.id)}
                  data-testid="cc-input-item"
                >
                  <span
                    className={`${styles.deviceIcon} ${
                      dev.isDefault
                        ? hub.mic.muted
                          ? styles.circleDanger
                          : styles.circleActive
                        : ''
                    }`}
                  >
                    {dev.isDefault && hub.mic.muted ? <MicOff size={14} /> : <Mic size={14} />}
                  </span>
                  <span className={styles.deviceName} title={dev.name}>
                    {dev.name}
                  </span>
                  {dev.isDefault && <Check size={14} className={styles.deviceCheck} />}
                </button>
              ))
            )}
          </div>
        </section>

        {/* Real Microphone Input Volume & One-click Mute */}
        <section className={`${styles.glassTile} ${styles.sliderCard}`}>
          <div className={styles.sliderLabelRow}>
            <span className={styles.sliderTitle}>
              麦克风音量{activeInput ? ` · ${activeInput.name.split(' ')[0]}` : ''}
            </span>
            <span className={`${styles.sliderValue} ${hub.mic.muted ? styles.dangerText : ''}`}>
              {hub.mic.muted ? '已静音' : `${micDraft}%`}
            </span>
          </div>
          <div className={styles.capsuleWrap}>
            <button
              type="button"
              className={`${styles.capsuleIconBtn} ${hub.mic.muted ? styles.dangerText : ''}`}
              onClick={() => void window.desktopApi?.system.toggleMicMute().then(applyHub)}
              aria-label={hub.mic.muted ? '取消麦克风静音' : '静音麦克风'}
              data-testid="cc-audio-mic-mute"
            >
              {hub.mic.muted || micDraft === 0 ? <MicOff size={14} /> : <Mic size={14} />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={hub.mic.muted ? 0 : micDraft}
              onChange={(e) => handleMicChange(Number(e.target.value))}
              aria-label="麦克风输入音量"
              className={styles.capsuleRange}
              style={{ '--pct': `${hub.mic.muted ? 0 : micDraft}%` } as React.CSSProperties}
            />
          </div>
        </section>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.settingsLink}
            onClick={() => void window.desktopApi?.system.openWinSettings('sound')}
          >
            <span>更多声音设置</span>
          </button>
          <button
            type="button"
            className={styles.settingsLink}
            onClick={() => void window.desktopApi?.system.openWinSettings('accessibility')}
          >
            <span>实时字幕 / 辅助功能</span>
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div
      className={styles.panel}
      role="dialog"
      aria-label="AuraDesk 液态玻璃控制中心"
      data-testid="control-center"
    >
      {/* Row 1: Classic macOS Bento Grid (Connectivity + Theme / Quick Toggles) */}
      <div className={styles.topGrid}>
        <section className={styles.glassTile}>
          <button
            type="button"
            className={styles.connRow}
            onClick={() => void window.desktopApi?.system.openWinSettings('network')}
            aria-label={`网络：${telemetry.network.name}`}
          >
            <span
              className={`${styles.circleIcon} ${
                telemetry.network.connected ? styles.circleActive : ''
              }`}
            >
              {telemetry.network.kind === 'ethernet' ? <Network size={14} /> : <Wifi size={14} />}
            </span>
            <div className={styles.connText}>
              <span className={styles.connTitle}>
                {telemetry.network.kind === 'ethernet' ? '以太网' : 'WLAN'}
              </span>
              <span className={styles.connSub}>{telemetry.network.name}</span>
            </div>
          </button>

          <button
            type="button"
            className={styles.connRow}
            onClick={() => void window.desktopApi?.system.openWinSettings('bluetooth')}
            aria-label="打开 Windows 蓝牙设置"
          >
            <span className={`${styles.circleIcon} ${styles.circleActive}`}>
              <Bluetooth size={14} />
            </span>
            <div className={styles.connText}>
              <span className={styles.connTitle}>蓝牙</span>
              <span className={styles.connSub}>设备与连接</span>
            </div>
          </button>

          <button
            type="button"
            className={styles.connRow}
            onClick={() =>
              void updateConfig({ hideWindowsTaskbar: !config.hideWindowsTaskbar })
            }
            aria-label={config.hideWindowsTaskbar ? '恢复原生任务栏' : '隐藏原生任务栏'}
            aria-pressed={config.hideWindowsTaskbar}
          >
            <span
              className={`${styles.circleIcon} ${
                config.hideWindowsTaskbar ? styles.circleActive : ''
              }`}
            >
              <PanelBottom size={14} />
            </span>
            <div className={styles.connText}>
              <span className={styles.connTitle}>原生任务栏</span>
              <span className={styles.connSub}>
                {config.hideWindowsTaskbar ? '已隐藏' : '显示中'}
              </span>
            </div>
          </button>
        </section>

        <div className={styles.rightStack}>
          <button
            type="button"
            className={`${styles.glassTile} ${styles.modeTile}`}
            onClick={() =>
              void updateConfig({ theme: config.theme === 'light' ? 'dark' : 'light' })
            }
            aria-label={config.theme === 'light' ? '切换深色液态玻璃' : '切换浅色液态玻璃'}
            data-testid="cc-theme-toggle"
          >
            <span className={`${styles.circleIcon} ${styles.circleActive}`}>
              {config.theme === 'light' ? <Sun size={14} /> : <Moon size={14} />}
            </span>
            <div className={styles.connText}>
              <span className={styles.connTitle}>外观主题</span>
              <span className={styles.connSub}>
                {config.theme === 'light' ? '浅色液态玻璃' : '深色液态玻璃'}
              </span>
            </div>
          </button>

          <div className={styles.miniTwoCol}>
            <button
              type="button"
              className={`${styles.glassTile} ${styles.miniTile} ${
                config.topbarTransparent ? styles.miniTileActive : ''
              }`}
              onClick={() =>
                void updateConfig({ topbarTransparent: !config.topbarTransparent })
              }
              aria-pressed={config.topbarTransparent}
              aria-label="切换顶栏全透明无底框"
              data-testid="cc-transparent-toggle"
            >
              <Eye size={15} />
              <span>顶栏全透</span>
            </button>

            <button
              type="button"
              className={`${styles.glassTile} ${styles.miniTile}`}
              onClick={() => void window.desktopApi?.overlay.toggleWidgetsDrawer()}
              aria-label="打开右侧小组件中心"
            >
              <LayoutGrid size={15} />
              <span>小组件栏</span>
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Windows 11 Quick Actions Strip (Live Mic Mute, Project/Multi-Monitor, Screenshot, Native Win+A) */}
      <div className={styles.winQuickGrid}>
        <button
          type="button"
          className={`${styles.glassTile} ${styles.quickTile} ${
            hub.mic.muted ? styles.quickTileDanger : hub.mic.available ? styles.quickTileOn : ''
          }`}
          onClick={() => void window.desktopApi?.system.toggleMicMute().then(applyHub)}
          aria-pressed={!hub.mic.muted}
          aria-label={hub.mic.muted ? '取消麦克风静音' : '一键静音麦克风'}
          title={
            activeInput
              ? `${activeInput.name}（点击切换静音）`
              : '点击切换系统麦克风静音'
          }
          data-testid="cc-mic-toggle"
        >
          {hub.mic.muted ? <MicOff size={15} /> : <Mic size={15} />}
          <span>{hub.mic.muted ? '麦已静音' : '麦克风'}</span>
        </button>

        <button
          type="button"
          className={`${styles.glassTile} ${styles.quickTile}`}
          onClick={() => void window.desktopApi?.system.runQuickAction('project')}
          aria-label="多屏投影切换 (Win+P)"
          title="切换复制 / 扩展 / 外接显示器 (Win+P)"
          data-testid="cc-project-btn"
        >
          <Cast size={15} />
          <span>多屏投影</span>
        </button>

        <button
          type="button"
          className={`${styles.glassTile} ${styles.quickTile}`}
          onClick={() => void window.desktopApi?.system.runQuickAction('screenshot')}
          aria-label="Windows 区域截图 (Win+Shift+S)"
          title="唤起 Windows 区域截图工具"
          data-testid="cc-snip-btn"
        >
          <Scissors size={15} />
          <span>区域截图</span>
        </button>

        <button
          type="button"
          className={`${styles.glassTile} ${styles.quickTile}`}
          onClick={() => void window.desktopApi?.system.runQuickAction('quickSettings')}
          aria-label="打开 Windows 11 原生快捷面板 (Win+A)"
          title="唤起 Windows 11 原生快捷设置（飞行模式/工作室效果/实时字幕）"
          data-testid="cc-win-quick-btn"
        >
          <SlidersHorizontal size={15} />
          <span>Win 快捷</span>
        </button>
      </div>

      {/* Row 3: Real Laptop Screen Brightness Slider + Night Light shortcut */}
      <section className={`${styles.glassTile} ${styles.sliderCard}`} data-testid="cc-brightness-card">
        <div className={styles.sliderLabelRow}>
          <div className={styles.sliderTitleGroup}>
            <span className={styles.sliderTitle}>显示器亮度</span>
            <button
              type="button"
              className={styles.inlineLinkBtn}
              onClick={() => void window.desktopApi?.system.openWinSettings('nightlight')}
              title="打开 Windows 夜间模式（护眼色温）"
            >
              夜间护眼
            </button>
          </div>
          <span className={styles.sliderValue}>
            {hub.brightness.available ? `${brightnessDraft}%` : '外接/系统管理'}
          </span>
        </div>
        <div className={styles.capsuleWrap}>
          <span className={styles.capsuleIconStatic} aria-hidden="true">
            <SunMedium size={14} />
          </span>
          <input
            type="range"
            min={5}
            max={100}
            step={1}
            disabled={!hub.brightness.available}
            value={hub.brightness.available ? brightnessDraft : 100}
            onChange={(e) => handleBrightnessChange(Number(e.target.value))}
            aria-label="屏幕亮度"
            className={styles.capsuleRange}
            style={
              {
                '--pct': `${hub.brightness.available ? Math.round(((brightnessDraft - 5) / 95) * 100) : 100}%`,
              } as React.CSSProperties
            }
          />
        </div>
      </section>

      {/* Row 4: Real Windows Master Volume + Speaker / Microphone Device Switcher */}
      <section className={`${styles.glassTile} ${styles.sliderCard}`}>
        <div className={styles.sliderLabelRow}>
          <div className={styles.sliderTitleGroup}>
            <span className={styles.sliderTitle}>声音</span>
            {activeOutput && (
              <span className={styles.activeDevCut} title={activeOutput.name}>
                {activeOutput.name}
              </span>
            )}
          </div>
          <div className={styles.sliderRightGroup}>
            <span className={styles.sliderValue}>
              {isVolMuted ? '已静音' : `${volumeDraft}%`}
            </span>
            <button
              type="button"
              className={styles.audioSwitchBtn}
              onClick={() => {
                setView('audio');
                void refreshHub();
              }}
              aria-label="切换扬声器与麦克风设备"
              title="切换扬声器、耳机与麦克风"
              data-testid="cc-audio-switcher"
            >
              <AudioLines size={12} />
              <span>设备</span>
              <ChevronRight size={12} />
            </button>
          </div>
        </div>
        <div className={styles.capsuleWrap}>
          <button
            type="button"
            className={styles.capsuleIconBtn}
            onClick={() => void window.desktopApi?.system.toggleMute().then(() => void refreshHub())}
            aria-label={isVolMuted ? '取消静音' : '静音'}
          >
            {isVolMuted || volumeDraft === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={isVolMuted ? 0 : volumeDraft}
            onChange={(e) => handleVolumeChange(Number(e.target.value))}
            aria-label="系统主音量"
            className={styles.capsuleRange}
            style={{ '--pct': `${isVolMuted ? 0 : volumeDraft}%` } as React.CSSProperties}
          />
        </div>
      </section>

      {/* Row 5: Liquid Glass Opacity */}
      <section className={`${styles.glassTile} ${styles.sliderCard}`}>
        <div className={styles.sliderLabelRow}>
          <span className={styles.sliderTitle}>液态玻璃不透明度</span>
          <span className={styles.sliderValue}>{Math.round(config.glassOpacity * 100)}%</span>
        </div>
        <div className={styles.capsuleWrap}>
          <span className={styles.capsuleIconStatic} aria-hidden="true">
            <Sparkles size={13.5} />
          </span>
          <input
            type="range"
            min={25}
            max={92}
            step={1}
            value={Math.round(config.glassOpacity * 100)}
            onChange={(e) => void updateConfig({ glassOpacity: Number(e.target.value) / 100 })}
            aria-label="液态玻璃不透明度"
            className={styles.capsuleRange}
            style={
              {
                '--pct': `${Math.round(((config.glassOpacity - 0.25) / (0.92 - 0.25)) * 100)}%`,
              } as React.CSSProperties
            }
          />
        </div>
      </section>

      {/* Row 6: Media Playback Controls */}
      <section className={`${styles.glassTile} ${styles.mediaCard}`}>
        <div className={styles.mediaInfo}>
          <span className={styles.connTitle}>媒体播放控制</span>
          <span className={styles.connSub}>控制当前播放器 / 浏览器音视频</span>
        </div>
        <div className={styles.mediaBtns}>
          <button
            type="button"
            className={styles.mediaBtn}
            onClick={() => void window.desktopApi?.system.sendMediaKey('prev')}
            aria-label="上一曲"
          >
            <SkipBack size={14} />
          </button>
          <button
            type="button"
            className={`${styles.mediaBtn} ${styles.mediaPlayBtn}`}
            onClick={() => void window.desktopApi?.system.sendMediaKey('playPause')}
            aria-label="播放或暂停"
          >
            <Play size={14} />
          </button>
          <button
            type="button"
            className={styles.mediaBtn}
            onClick={() => void window.desktopApi?.system.sendMediaKey('next')}
            aria-label="下一曲"
          >
            <SkipForward size={14} />
          </button>
        </div>
      </section>

      {/* Footer: Battery, Telemetry, Windows Settings & AuraDesk Console */}
      <footer className={styles.footer}>
        <div className={styles.telemetrySummary}>
          {telemetry.batteryPercent !== null && (
            <>
              <button
                type="button"
                className={styles.metricBtn}
                onClick={() => void window.desktopApi?.system.openWinSettings('power')}
                title="打开电源与电池设置"
              >
                <BatteryCharging size={12.5} /> {telemetry.batteryPercent}%
              </button>
              <span className={styles.metricDot} />
            </>
          )}
          <span className={styles.metricItem}>
            <Cpu size={12} /> {telemetry.cpuPercent}%
          </span>
          <span className={styles.metricDot} />
          <span className={styles.metricItem}>
            <MemoryStick size={12} /> {telemetry.memUsedGb}/{telemetry.memTotalGb}G
          </span>
        </div>
        <div className={styles.footerBtns}>
          <button
            type="button"
            className={styles.footerIconBtn}
            onClick={() => void window.desktopApi?.system.openWinSettings('home')}
            aria-label="打开 Windows 系统设置"
            title="Windows 系统设置"
          >
            <Settings size={13} />
          </button>
          <button
            type="button"
            className={styles.settingsLink}
            onClick={() => void window.desktopApi?.overlay.openSettings('appearance')}
            aria-label="打开 AuraDesk 控制台"
          >
            <span>控制台</span>
          </button>
        </div>
      </footer>
    </div>
  );
}

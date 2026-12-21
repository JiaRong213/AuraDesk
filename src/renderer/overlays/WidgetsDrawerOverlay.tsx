import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  ChevronLeft,
  ChevronRight,
  Cpu,
  MemoryStick,
  RefreshCw,
  StickyNote,
  X,
} from 'lucide-react';
import { createInitialTelemetry } from '@shared/defaults';
import type { BackgroundTaskItem, SystemTelemetry } from '@shared/types';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import styles from './WidgetsDrawerOverlay.module.css';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function getGreeting(hour: number): string {
  if (hour < 6) return '夜深了，早点休息';
  if (hour < 12) return '早安，开启清爽一天';
  if (hour < 18) return '午后好，保持专注';
  return '晚上好，放松一下';
}

function formatUptime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} 小时 ${m} 分钟` : `${m} 分钟`;
}

export function WidgetsDrawerOverlay() {
  const { config, updateConfig } = useBeautifierConfig();
  const [telemetry, setTelemetry] = useState<SystemTelemetry>(() => createInitialTelemetry());
  const [bgTasks, setBgTasks] = useState<BackgroundTaskItem[]>([]);
  const [bgLoading, setBgLoading] = useState(false);
  const [bgBusyKey, setBgBusyKey] = useState<string | null>(null);
  const [bgForceKey, setBgForceKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [monthOffset, setMonthOffset] = useState(0);
  const [noteDraft, setNoteDraft] = useState(config.stickyNoteText);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadBgTasks = useCallback(async () => {
    const api = window.desktopApi;
    if (!api) return;
    setBgLoading(true);
    try {
      const list = await api.system.listBackgroundTasks();
      setBgTasks(list);
    } finally {
      setBgLoading(false);
    }
  }, []);

  useEffect(() => {
    setNoteDraft(config.stickyNoteText);
  }, [config.stickyNoteText]);

  useEffect(() => {
    const api = window.desktopApi;
    if (!api) return;
    void api.system.getTelemetry().then(setTelemetry);
    void loadBgTasks();
    const unsub = api.system.onTelemetryChange(setTelemetry);
    const onFocus = () => void loadBgTasks();
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadBgTasks]);

  const handleQuitBg = async (item: BackgroundTaskItem, force: boolean) => {
    const api = window.desktopApi;
    if (!api || bgBusyKey) return;
    setBgBusyKey(item.key);
    try {
      const res = await api.system.quitBackgroundTask(item.exePath, force);
      setBgTasks(res.tasks);
      if (!force && res.tasks.some((t) => t.key === item.key)) {
        setBgForceKey(item.key);
      } else {
        setBgForceKey((prev) => (prev === item.key ? null : prev));
      }
    } finally {
      setBgBusyKey(null);
    }
  };

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.desktopApi?.overlay.closeSelf();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleNoteChange = (val: string) => {
    setNoteDraft(val);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void updateConfig({ stickyNoteText: val });
    }, 350);
  };

  const calData = useMemo(() => {
    const viewDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstWeekday = viewDate.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
    return { year, month: month + 1, cells, today: isCurrentMonth ? now.getDate() : -1 };
  }, [now, monthOffset]);

  const hhmm = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const sec = String(now.getSeconds()).padStart(2, '0');
  const fullDate = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(now);

  return (
    <aside
      className={styles.drawer}
      role="dialog"
      aria-label="小组件中心"
      data-testid="widgets-drawer"
    >
      {/* Card 1: Clock & Greeting */}
      <section className={styles.card}>
        <div className={styles.clockRow}>
          <span className={styles.clockBig}>{hhmm}</span>
          <span className={styles.clockSec}>{sec}</span>
        </div>
        <div className={styles.clockDate}>{fullDate}</div>
        <div className={styles.clockGreet}>{getGreeting(now.getHours())}</div>
      </section>

      {/* Card 2: Interactive Calendar Widget */}
      <section className={styles.card}>
        <div className={styles.calHeader}>
          <span className={styles.calTitle}>
            {calData.year} 年 {calData.month} 月
          </span>
          <div className={styles.calNav}>
            <button
              type="button"
              className={styles.calNavBtn}
              onClick={() => setMonthOffset((o) => o - 1)}
              aria-label="上个月"
            >
              <ChevronLeft size={14} />
            </button>
            {monthOffset !== 0 && (
              <button
                type="button"
                className={styles.calTodayBtn}
                onClick={() => setMonthOffset(0)}
                aria-label="回到本月"
              >
                今天
              </button>
            )}
            <button
              type="button"
              className={styles.calNavBtn}
              onClick={() => setMonthOffset((o) => o + 1)}
              aria-label="下个月"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className={styles.calWeekRow}>
          {WEEKDAYS.map((w) => (
            <span key={w} className={styles.calWeekday}>
              {w}
            </span>
          ))}
        </div>

        <div className={styles.calGrid}>
          {calData.cells.map((day, idx) => (
            <span
              key={idx}
              className={`${styles.calCell} ${
                day !== null && day === calData.today ? styles.calToday : ''
              }`}
            >
              {day ?? ''}
            </span>
          ))}
        </div>
      </section>

      {/* Card 3: Real-time System Monitor */}
      <section className={styles.card}>
        <div className={styles.cardHeading}>系统状态</div>
        <div className={styles.meterBlock}>
          <div className={styles.meterHead}>
            <span className={styles.meterLabel}>
              <Cpu size={13} /> 处理器 CPU
            </span>
            <span className={styles.meterVal}>{telemetry.cpuPercent}%</span>
          </div>
          <div className={styles.barTrack}>
            <div
              className={styles.barFill}
              style={{ width: `${Math.max(4, telemetry.cpuPercent)}%` }}
            />
          </div>
        </div>

        <div className={styles.meterBlock}>
          <div className={styles.meterHead}>
            <span className={styles.meterLabel}>
              <MemoryStick size={13} /> 内存 RAM
            </span>
            <span className={styles.meterVal}>
              {telemetry.memUsedGb} / {telemetry.memTotalGb} GB ({telemetry.memPercent}%)
            </span>
          </div>
          <div className={styles.barTrack}>
            <div
              className={`${styles.barFill} ${styles.barFillMem}`}
              style={{ width: `${Math.max(4, telemetry.memPercent)}%` }}
            />
          </div>
        </div>

        <div className={styles.statFoot}>
          <span>已运行 {formatUptime(telemetry.uptimeMinutes)}</span>
          {telemetry.batteryPercent !== null && (
            <span className={styles.battMini}>
              <BatteryCharging size={12} /> {telemetry.batteryPercent}%
            </span>
          )}
        </div>
      </section>

      {/* Card 4: Background Tasks Widget (macOS-style background app monitor & quick quit) */}
      <section className={styles.card} data-testid="widgets-bg-card">
        <div className={styles.bgHeader}>
          <div className={styles.bgTitleWrap}>
            <Activity size={13} className={styles.noteIcon} aria-hidden="true" />
            <span className={styles.cardHeading}>后台任务</span>
            <span className={styles.bgCountPill}>{bgTasks.length}</span>
          </div>
          <div className={styles.bgHeadBtns}>
            <button
              type="button"
              className={styles.calNavBtn}
              onClick={() => void loadBgTasks()}
              aria-label="刷新后台任务"
              title="刷新"
            >
              <RefreshCw size={12} className={bgLoading ? styles.spin : ''} />
            </button>
            <button
              type="button"
              className={styles.calTodayBtn}
              onClick={() => void window.desktopApi?.overlay.toggleBackgroundTasks()}
              aria-label="展开全部后台任务"
            >
              全部
            </button>
          </div>
        </div>

        {bgTasks.length === 0 ? (
          <div className={styles.bgEmpty}>暂无运行中的后台用户应用</div>
        ) : (
          <div className={styles.bgList}>
            {bgTasks.slice(0, 5).map((item) => {
              const needForce = bgForceKey === item.key || !item.hasVisibleWindow;
              const isBusy = bgBusyKey === item.key;
              return (
                <div key={item.key} className={styles.bgRow}>
                  <button
                    type="button"
                    className={styles.bgRowMain}
                    onClick={() => void window.desktopApi?.system.focusBackgroundTask(item.exePath)}
                    title={`唤起 ${item.name}`}
                  >
                    <img
                      src={item.iconDataUrl}
                      alt=""
                      className={styles.bgIcon}
                      draggable={false}
                    />
                    <span className={styles.bgName}>{item.name}</span>
                    <span className={styles.bgTag}>
                      {item.hasVisibleWindow ? `${item.memoryMb}M` : '后台'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.bgQuitBtn} ${needForce ? styles.bgQuitForce : ''}`}
                    disabled={isBusy}
                    onClick={() => void handleQuitBg(item, needForce)}
                    aria-label={`${needForce ? '彻底退出' : '关闭'} ${item.name}`}
                    title={needForce ? '彻底退出后台应用' : '关闭窗口'}
                  >
                    {bgForceKey === item.key ? '退出' : <X size={12} />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Card 5: Quick Sticky Note */}
      <section className={styles.card}>
        <div className={styles.noteHeader}>
          <span className={styles.cardHeading}>快捷便签</span>
          <StickyNote size={13} className={styles.noteIcon} aria-hidden="true" />
        </div>
        <textarea
          value={noteDraft}
          onChange={(e) => handleNoteChange(e.target.value)}
          className={styles.noteTextarea}
          placeholder="记录灵感与待办，离线自动保存…"
          aria-label="小组件快捷便签"
          rows={4}
          spellCheck={false}
        />
      </section>
    </aside>
  );
}

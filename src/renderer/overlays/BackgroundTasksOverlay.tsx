import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ExternalLink, Power, RefreshCw, Search, X } from 'lucide-react';
import type { BackgroundTaskItem } from '@shared/types';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import styles from './BackgroundTasksOverlay.module.css';

type FilterTab = 'all' | 'tray' | 'window';

export function BackgroundTasksOverlay() {
  useBeautifierConfig();
  const [tasks, setTasks] = useState<BackgroundTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [forcePromptKey, setForcePromptKey] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    const api = window.desktopApi;
    if (!api) return;
    setLoading(true);
    try {
      const list = await api.system.listBackgroundTasks();
      setTasks(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
    const onFocus = () => void loadTasks();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.desktopApi?.overlay.closeSelf();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKey);
    };
  }, [loadTasks]);

  const counts = useMemo(() => {
    let tray = 0;
    let win = 0;
    for (const t of tasks) {
      if (t.hasVisibleWindow) win++;
      else tray++;
    }
    return { all: tasks.length, tray, window: win };
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (tab === 'tray' && t.hasVisibleWindow) return false;
      if (tab === 'window' && !t.hasVisibleWindow) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.windowTitle.toLowerCase().includes(q) ||
        t.exePath.toLowerCase().includes(q)
      );
    });
  }, [tasks, tab, query]);

  const totalMemMb = useMemo(
    () => tasks.reduce((acc, item) => acc + item.memoryMb, 0),
    [tasks]
  );

  const handleQuit = async (item: BackgroundTaskItem, force: boolean) => {
    const api = window.desktopApi;
    if (!api || busyKey) return;
    setBusyKey(item.key);
    try {
      const res = await api.system.quitBackgroundTask(item.exePath, force);
      setTasks(res.tasks);
      // If graceful WM_CLOSE left the app alive (e.g. minimized to tray), offer one-click Force Quit
      if (!force && res.tasks.some((t) => t.key === item.key)) {
        setForcePromptKey(item.key);
      } else {
        setForcePromptKey((prev) => (prev === item.key ? null : prev));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleFocus = async (item: BackgroundTaskItem) => {
    await window.desktopApi?.system.focusBackgroundTask(item.exePath);
    await window.desktopApi?.overlay.closeSelf();
  };

  return (
    <section
      className={styles.panel}
      role="dialog"
      aria-label="后台任务管理"
      data-testid="bg-tasks-panel"
    >
      <header className={styles.header}>
        <div className={styles.titleWrap}>
          <span className={styles.titleBadge}>
            <Activity size={13} />
          </span>
          <div>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>后台任务</h2>
              <span className={styles.countPill}>{tasks.length}</span>
            </div>
            <div className={styles.sub}>仿 macOS 菜单栏收纳 · 支持一键优雅关闭或彻底退出</div>
          </div>
        </div>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={() => void loadTasks()}
          aria-label="刷新后台任务列表"
          title="刷新列表"
        >
          <RefreshCw size={13} className={loading ? styles.spin : ''} />
        </button>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="任务筛选">
          {(
            [
              { id: 'all', label: `全部 ${counts.all}` },
              { id: 'tray', label: `后台常驻 ${counts.tray}` },
              { id: 'window', label: `窗口 ${counts.window}` },
            ] as Array<{ id: FilterTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`${styles.tabBtn} ${tab === t.id ? styles.tabActive : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <label className={styles.searchWrap}>
          <Search size={13} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="搜索后台软件…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="搜索后台任务"
          />
          {query && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => setQuery('')}
              aria-label="清除搜索"
            >
              <X size={11} />
            </button>
          )}
        </label>
      </div>

      <div className={styles.list} role="list">
        {loading && tasks.length === 0 ? (
          <div className={styles.empty}>正在扫描后台常驻应用…</div>
        ) : filtered.length === 0 ? (
          <div className={styles.empty}>当前分类下没有运行中的用户应用</div>
        ) : (
          filtered.map((item) => {
            const isBusy = busyKey === item.key;
            const needForce = forcePromptKey === item.key;
            return (
              <div
                key={item.key}
                className={styles.row}
                role="listitem"
                data-testid="bg-task-row"
              >
                <button
                  type="button"
                  className={styles.rowMain}
                  onClick={() => void handleFocus(item)}
                  title={`点击唤起 ${item.name}`}
                >
                  <span
                    className={
                      item.iconShape === 'full-squircle' ? styles.iconFull : styles.iconFramed
                    }
                  >
                    <img
                      src={item.iconDataUrl}
                      alt=""
                      className={
                        item.iconShape === 'full-squircle' ? styles.imgFull : styles.imgFramed
                      }
                      draggable={false}
                    />
                  </span>
                  <div className={styles.meta}>
                    <div className={styles.nameRow}>
                      <span className={styles.name}>{item.name}</span>
                      <span
                        className={`${styles.statusTag} ${
                          item.hasVisibleWindow ? styles.tagWindow : styles.tagTray
                        }`}
                      >
                        {item.hasVisibleWindow ? '窗口' : '后台常驻'}
                      </span>
                    </div>
                    <div className={styles.detail}>
                      <span>{item.memoryMb} MB</span>
                      {item.processCount > 1 && <span>· {item.processCount} 进程</span>}
                      {item.windowTitle && (
                        <span className={styles.winCut}>· {item.windowTitle}</span>
                      )}
                    </div>
                  </div>
                </button>

                <div className={styles.actions}>
                  {item.hasVisibleWindow && !needForce ? (
                    <>
                      <button
                        type="button"
                        className={styles.closeBtn}
                        disabled={isBusy}
                        onClick={() => void handleQuit(item, false)}
                        aria-label={`关闭 ${item.name}`}
                        title="优雅关闭窗口"
                      >
                        关闭
                      </button>
                      <button
                        type="button"
                        className={styles.forceIconBtn}
                        disabled={isBusy}
                        onClick={() => void handleQuit(item, true)}
                        aria-label={`强制彻底退出 ${item.name}`}
                        title="强制彻底退出后台进程"
                      >
                        <Power size={12} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={`${styles.closeBtn} ${styles.forceBtn}`}
                      disabled={isBusy}
                      onClick={() => void handleQuit(item, true)}
                      aria-label={`彻底退出 ${item.name}`}
                      title={
                        needForce
                          ? '该应用已最小化到托盘，点击彻底结束进程'
                          : '彻底退出此后台常驻应用'
                      }
                    >
                      {isBusy ? '退出中' : needForce ? '彻底退出' : '退出'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <footer className={styles.footer}>
        <span className={styles.footStat}>
          用户应用总占用约 {(totalMemMb / 1024).toFixed(2)} GB
        </span>
        <button
          type="button"
          className={styles.footLink}
          onClick={() => {
            void window.desktopApi?.system.openTaskManager();
            void window.desktopApi?.overlay.closeSelf();
          }}
        >
          <span>任务管理器</span>
          <ExternalLink size={11} />
        </button>
      </footer>
    </section>
  );
}

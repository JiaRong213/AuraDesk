import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, FolderOpen, Pin, RefreshCw, Search, X } from 'lucide-react';
import type { DesktopDrawerItem, DesktopDrawerView } from '@shared/types';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import styles from './DesktopDrawerOverlay.module.css';

type TabMode = 'shortcuts' | 'files';

interface TileMenuState {
  item: DesktopDrawerItem;
  x: number;
  y: number;
}

export function DesktopDrawerOverlay() {
  useBeautifierConfig();
  const [view, setView] = useState<DesktopDrawerView | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabMode>('shortcuts');
  const [query, setQuery] = useState('');
  const [tileMenu, setTileMenu] = useState<TileMenuState | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastLoadAtRef = useRef(0);

  const load = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastLoadAtRef.current < 1500) return;
    lastLoadAtRef.current = now;
    setLoading(true);
    void window.desktopApi?.drawer
      .getView()
      .then((res) => {
        setView(res);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load(true);
    const onFocus = () => {
      load(false);
      setTileMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tileMenu) {
          setTileMenu(null);
        } else {
          void window.desktopApi?.overlay.closeSelf();
        }
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKey);
    };
  }, [load, tileMenu]);

  const activeList = useMemo(() => {
    if (!view) return [];
    const base = tab === 'shortcuts' ? view.shortcuts : view.files;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((item) => item.name.toLowerCase().includes(q));
  }, [view, tab, query]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 1800);
  };

  const handleOpen = (item: DesktopDrawerItem) => {
    setTileMenu(null);
    void window.desktopApi?.drawer.openItem(item.fullPath);
    void window.desktopApi?.overlay.closeSelf();
  };

  const handleContext = (e: React.MouseEvent, item: DesktopDrawerItem) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 168;
    const menuH = item.kind === 'shortcut' ? 104 : 74;
    const x = Math.min(window.innerWidth - menuW - 12, Math.max(12, e.clientX));
    const y = Math.min(window.innerHeight - menuH - 12, Math.max(12, e.clientY));
    setTileMenu({ item, x, y });
  };

  const handlePinToDock = async (item: DesktopDrawerItem, side: 'left' | 'right' = 'left') => {
    setTileMenu(null);
    const payload = {
      name: item.name,
      exePath: item.targetPath || item.fullPath,
      args: item.targetArgs,
    };
    if (side === 'right') {
      await window.desktopApi?.dock.pinRightApp(payload);
      showToast(`已将「${item.name}」添加到 Dock 右侧区`);
    } else {
      await window.desktopApi?.dock.pinApp(payload);
      showToast(`已将「${item.name}」固定到 Dock 左侧区`);
    }
  };

  return (
    <div
      className={styles.panel}
      role="dialog"
      aria-label="桌面快捷收纳栏"
      data-testid="desktop-drawer"
      onClick={() => tileMenu && setTileMenu(null)}
    >
      <header className={styles.header}>
        <div className={styles.tabs} role="tablist" aria-label="收纳分类">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'shortcuts'}
            className={`${styles.tabBtn} ${tab === 'shortcuts' ? styles.tabActive : ''}`}
            onClick={() => setTab('shortcuts')}
          >
            <span>快捷方式</span>
            <span className={styles.tabBadge}>{view?.shortcuts.length ?? 0}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'files'}
            className={`${styles.tabBtn} ${tab === 'files' ? styles.tabActive : ''}`}
            onClick={() => setTab('files')}
          >
            <span>桌面文件</span>
            <span className={styles.tabBadge}>{view?.files.length ?? 0}</span>
          </button>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => load(true)}
            aria-label="重新扫描桌面快捷方式"
            title="刷新桌面快捷方式"
          >
            <RefreshCw size={13.5} className={loading ? styles.spinning : ''} />
          </button>
          <button
            type="button"
            className={styles.textBtn}
            onClick={() => {
              void window.desktopApi?.drawer.openDesktopFolder();
              void window.desktopApi?.overlay.closeSelf();
            }}
            aria-label="打开桌面文件夹"
          >
            <span>打开桌面</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </header>

      <div className={styles.searchWrap}>
        <Search size={13.5} className={styles.searchIcon} />
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            tab === 'shortcuts' ? '搜索桌面快捷方式与软件…' : '搜索桌面文件与文件夹…'
          }
          className={styles.searchInput}
          aria-label="搜索桌面收纳项"
        />
        {query && (
          <button
            type="button"
            className={styles.clearBtn}
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
            aria-label="清空搜索"
          >
            <X size={12} />
          </button>
        )}
      </div>

      <div className={styles.gridWrap}>
        {loading && !view ? (
          <div className={styles.empty}>正在自动识别桌面快捷方式…</div>
        ) : activeList.length === 0 ? (
          <div className={styles.empty}>
            {query ? '未找到匹配项' : tab === 'shortcuts' ? '桌面暂无快捷方式' : '桌面暂无其他文件'}
          </div>
        ) : (
          <div className={styles.grid}>
            {activeList.map((item) => (
              <button
                key={item.fullPath}
                type="button"
                className={styles.tile}
                onClick={() => handleOpen(item)}
                onContextMenu={(e) => handleContext(e, item)}
                title={`${item.name}（点击打开 · 右键更多）`}
              >
                <span className={styles.iconSquircle}>
                  <img
                    src={item.iconDataUrl}
                    alt=""
                    className={styles.itemIcon}
                    draggable={false}
                  />
                </span>
                <span className={styles.itemName}>{item.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <footer className={styles.footer}>
        <span>{toast ?? '已自动收纳用户桌面与公共桌面快捷方式'}</span>
        <span>右键固定到 Dock</span>
      </footer>

      {tileMenu && (
        <div
          className={styles.tileMenu}
          style={{ left: `${tileMenu.x}px`, top: `${tileMenu.y}px` }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => handleOpen(tileMenu.item)}
          >
            <ExternalLink size={13} />
            <span>打开</span>
          </button>
          {tileMenu.item.kind === 'shortcut' && (
            <>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => void handlePinToDock(tileMenu.item, 'left')}
              >
                <Pin size={13} />
                <span>固定到 Dock 左侧</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={styles.menuItem}
                onClick={() => void handlePinToDock(tileMenu.item, 'right')}
              >
                <Pin size={13} />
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
              void window.desktopApi?.overlay.closeSelf();
            }}
          >
            <FolderOpen size={13} />
            <span>在文件夹中显示</span>
          </button>
        </div>
      )}
    </div>
  );
}

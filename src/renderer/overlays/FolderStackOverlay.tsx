import { useEffect, useState } from 'react';
import { ExternalLink, FolderCog, FolderOpen } from 'lucide-react';
import type { FolderStackView } from '@shared/types';
import { useBeautifierConfig } from '../hooks/useBeautifierConfig';
import styles from './FolderStackOverlay.module.css';

export function FolderStackOverlay() {
  useBeautifierConfig();
  const [view, setView] = useState<FolderStackView | null>(null);

  const load = () => {
    void window.desktopApi?.stack.getView().then(setView);
  };

  useEffect(() => {
    load();
    const onFocus = () => load();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.desktopApi?.overlay.closeSelf();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleOpenItem = (fullPath: string) => {
    void window.desktopApi?.stack.openItem(fullPath);
    void window.desktopApi?.overlay.closeSelf();
  };

  const handleChangeFolder = async () => {
    const updated = await window.desktopApi?.config.pickStackFolder();
    if (updated) load();
  };

  return (
    <div
      className={styles.panel}
      role="dialog"
      aria-label="文件夹栈快速预览"
      data-testid="folder-stack"
    >
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <FolderOpen size={15} className={styles.folderIcon} />
          <span className={styles.title}>{view?.folderName ?? '下载'}</span>
          <span className={styles.count}>最近 {view?.items.length ?? 0} 项</span>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={() => void handleChangeFolder()}
            aria-label="更改绑定文件夹"
            title="更改绑定目录"
          >
            <FolderCog size={13.5} />
          </button>
          <button
            type="button"
            className={styles.actionTextBtn}
            onClick={() => {
              void window.desktopApi?.stack.openFolder();
              void window.desktopApi?.overlay.closeSelf();
            }}
            aria-label="在文件资源管理器中打开"
          >
            <span>打开目录</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </header>

      <div className={styles.gridWrap}>
        {!view ? (
          <div className={styles.empty}>正在读取目录…</div>
        ) : view.items.length === 0 ? (
          <div className={styles.empty}>此文件夹暂无文件</div>
        ) : (
          <div className={styles.grid}>
            {view.items.map((item) => (
              <button
                key={item.fullPath}
                type="button"
                className={styles.tile}
                onClick={() => handleOpenItem(item.fullPath)}
                title={`${item.name} (${item.sizeLabel})`}
              >
                <img
                  src={item.iconDataUrl}
                  alt=""
                  className={styles.itemIcon}
                  draggable={false}
                />
                <span className={styles.itemName}>{item.name}</span>
                <span className={styles.itemMeta}>{item.sizeLabel}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import { CloseGlyph, MaximizeGlyph, MinimizeGlyph } from '../../icons/TrafficGlyphs';
import styles from './TrafficLights.module.css';

interface TrafficLightsProps {
  variant: 'host' | 'window';
  active: boolean;
  isMaximized?: boolean;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  labels: {
    close: string;
    minimize: string;
    maximize: string;
  };
}

export function TrafficLights({
  variant,
  active,
  isMaximized = false,
  onClose,
  onMinimize,
  onMaximize,
  labels,
}: TrafficLightsProps) {
  const stopPointer = (e: React.PointerEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className={`${styles.group} ${variant === 'host' ? styles.host : styles.window} ${
        active ? styles.active : styles.inactive
      }`}
      data-no-drag="true"
      onPointerDown={stopPointer}
      role="group"
      aria-label={variant === 'host' ? '桌面窗口控制按钮' : '应用窗口控制按钮'}
    >
      <button
        type="button"
        className={`${styles.dot} ${styles.close}`}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label={labels.close}
        title={labels.close}
      >
        <span className={styles.glyph}>
          <CloseGlyph />
        </span>
      </button>

      <button
        type="button"
        className={`${styles.dot} ${styles.minimize}`}
        onClick={(e) => {
          e.stopPropagation();
          onMinimize();
        }}
        aria-label={labels.minimize}
        title={labels.minimize}
      >
        <span className={styles.glyph}>
          <MinimizeGlyph />
        </span>
      </button>

      <button
        type="button"
        className={`${styles.dot} ${styles.maximize}`}
        onClick={(e) => {
          e.stopPropagation();
          onMaximize();
        }}
        aria-label={labels.maximize}
        title={labels.maximize}
      >
        <span className={styles.glyph}>
          <MaximizeGlyph isMaximized={isMaximized} />
        </span>
      </button>
    </div>
  );
}

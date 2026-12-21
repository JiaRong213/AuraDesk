export function MacBatteryIcon({
  percent,
  charging,
}: {
  percent: number;
  charging: boolean;
}) {
  const clamped = Math.max(4, Math.min(100, percent));
  const fillW = (17 * clamped) / 100;
  const fillColor = clamped <= 20 && !charging ? '#ff3b30' : 'currentColor';

  return (
    <svg viewBox="0 0 26 13" width="23" height="11.5" fill="none" aria-hidden="true">
      <rect
        x="0.75"
        y="1"
        width="21.5"
        height="11"
        rx="3"
        stroke="currentColor"
        strokeOpacity="0.62"
        strokeWidth="1.2"
      />
      <rect x="2.6" y="2.8" width={fillW} height="7.4" rx="1.4" fill={fillColor} fillOpacity="0.92" />
      <path
        d="M23.8 4.4V8.6C24.6 8.3 25.1 7.5 25.1 6.5C25.1 5.5 24.6 4.7 23.8 4.4Z"
        fill="currentColor"
        fillOpacity="0.58"
      />
      {charging && (
        <path
          d="M12.6 1.8L9.1 6.8H11.8L10.8 11.2L14.9 6.0H12.1L12.6 1.8Z"
          fill="#ffffff"
          stroke="rgba(15,23,42,0.35)"
          strokeWidth="0.45"
        />
      )}
    </svg>
  );
}

export function MacWifiIcon({
  connected,
  kind,
}: {
  connected: boolean;
  kind: 'wifi' | 'ethernet' | 'offline';
}) {
  if (kind === 'ethernet' && connected) {
    return (
      <svg viewBox="0 0 16 16" width="14.5" height="14.5" fill="none" aria-hidden="true">
        <rect x="2.2" y="2.5" width="11.6" height="8.5" rx="1.8" stroke="currentColor" strokeWidth="1.35" />
        <path d="M5.5 13.5H10.5M8 11V13.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 18 14" width="15.5" height="12.5" fill="none" aria-hidden="true">
      <path
        d="M1.6 4.7C5.7 1.1 12.3 1.1 16.4 4.7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={connected ? 0.95 : 0.35}
      />
      <path
        d="M4.2 7.5C6.9 5.1 11.1 5.1 13.8 7.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={connected ? 0.95 : 0.35}
      />
      <path
        d="M6.8 10.2C8.0 9.1 10.0 9.1 11.2 10.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={connected ? 0.95 : 0.35}
      />
      <circle cx="9" cy="12.3" r="1.1" fill="currentColor" fillOpacity={connected ? 1 : 0.35} />
      {!connected && (
        <path d="M2.5 12.5L15.5 1.5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function MacSpotlightIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.8" stroke="currentColor" strokeWidth="1.55" />
      <path d="M10.7 10.7L14.2 14.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

export function MacControlCenterIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14.5" height="14.5" fill="none" aria-hidden="true">
      {/* Top switch pill (knob left) */}
      <rect x="1.5" y="2.2" width="13" height="5" rx="2.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="4.2" cy="4.7" r="1.8" fill="currentColor" />
      {/* Bottom switch pill (knob right) */}
      <rect x="1.5" y="8.8" width="13" height="5" rx="2.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="11.8" cy="11.3" r="1.8" fill="currentColor" />
    </svg>
  );
}

export function MacBackgroundTrayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" aria-hidden="true">
      <rect x="2" y="2.2" width="5" height="5" rx="1.4" fill="currentColor" fillOpacity="0.92" />
      <rect x="9" y="2.2" width="5" height="5" rx="1.4" fill="currentColor" fillOpacity="0.52" />
      <rect x="2" y="9" width="5" height="5" rx="1.4" fill="currentColor" fillOpacity="0.52" />
      <rect x="9" y="9" width="5" height="5" rx="1.4" fill="currentColor" fillOpacity="0.92" />
    </svg>
  );
}

export function MacDockFolderIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="macFolderBack" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#66c0ff" />
          <stop offset="100%" stopColor="#2685f0" />
        </linearGradient>
        <linearGradient id="macFolderFront" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#94d8ff" />
          <stop offset="30%" stopColor="#60bcff" />
          <stop offset="100%" stopColor="#2a8cf7" />
        </linearGradient>
        <linearGradient id="macFolderFold" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M5 17.5C5 13.6 8.1 10.5 12 10.5H24.2C26.4 10.5 28.4 11.6 29.6 13.4L31.4 15.8C32.1 16.8 33.2 17.4 34.4 17.4H52C55.9 17.4 59 20.5 59 24.4V49C59 52.9 55.9 56 52 56H12C8.1 56 5 52.9 5 49V17.5Z"
        fill="url(#macFolderBack)"
      />
      <rect x="6" y="19.5" width="52" height="3.5" rx="1.75" fill="#0d4da3" fillOpacity="0.24" />
      <rect x="5" y="20.8" width="54" height="35.2" rx="7.2" fill="url(#macFolderFront)" />
      <rect x="5.5" y="21.2" width="53" height="6" rx="6" fill="url(#macFolderFold)" />
      <rect
        x="5.6"
        y="21.4"
        width="52.8"
        height="34"
        rx="6.6"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.48"
        strokeWidth="1"
      />
      <circle cx="32" cy="39" r="10.2" fill="#0f5ec4" fillOpacity="0.22" />
      <path
        d="M32 32.8V42.4M32 42.4L27.6 38M32 42.4L36.4 38M26.8 45.2H37.2"
        stroke="#e8f6ff"
        strokeOpacity="0.92"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

interface AppIconProps {
  size?: number;
  className?: string;
}

export function StartMenuDockIcon({ size = 48, className }: AppIconProps) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="startChassis" x1="12%" y1="0%" x2="88%" y2="100%">
          <stop offset="0%" stopColor="#60c8ff" />
          <stop offset="38%" stopColor="#1e90ff" />
          <stop offset="82%" stopColor="#0a60e6" />
          <stop offset="100%" stopColor="#0744b8" />
        </linearGradient>
        <radialGradient id="startTopGlow" cx="50%" cy="6%" r="72%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.56" />
          <stop offset="52%" stopColor="#ffffff" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="startPaneA" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.99" />
          <stop offset="100%" stopColor="#dff1ff" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id="startPaneB" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f2f9ff" stopOpacity="0.94" />
          <stop offset="100%" stopColor="#c7e6ff" stopOpacity="0.86" />
        </linearGradient>
        <filter id="startDrop" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="1.4" stdDeviation="1.4" floodColor="#032266" floodOpacity="0.28" />
        </filter>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#startChassis)" />
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#startTopGlow)" />
      <rect
        x="4.6"
        y="4.6"
        width="54.8"
        height="54.8"
        rx="12.6"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.48"
        strokeWidth="1.15"
      />
      <g filter="url(#startDrop)">
        <rect x="16.2" y="16.2" width="14.2" height="14.2" rx="3.4" fill="url(#startPaneA)" />
        <rect x="33.6" y="16.2" width="14.2" height="14.2" rx="3.4" fill="url(#startPaneB)" />
        <rect x="16.2" y="33.6" width="14.2" height="14.2" rx="3.4" fill="url(#startPaneB)" />
        <rect x="33.6" y="33.6" width="14.2" height="14.2" rx="3.4" fill="url(#startPaneA)" fillOpacity="0.9" />
      </g>
    </svg>
  );
}

export function DesktopDrawerDockIcon({
  size = 48,
  className,
  previewIcons,
}: AppIconProps & { previewIcons?: string[] }) {
  const icons = (previewIcons ?? []).filter(Boolean).slice(0, 4);

  if (icons.length > 0) {
    return (
      <div className={className} aria-hidden="true">
        {[0, 1, 2, 3].map((slot) => {
          const src = icons[slot];
          return (
            <span key={slot} data-drawer-cell="true">
              {src ? <img src={src} alt="" draggable={false} /> : null}
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="drawerCrystal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f5f8ff" stopOpacity="0.96" />
          <stop offset="55%" stopColor="#dbe6f8" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#c4d4ef" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id="drawerTile1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="drawerTile2" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="100%" stopColor="#e11d48" />
        </linearGradient>
        <linearGradient id="drawerTile3" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id="drawerTile4" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#drawerCrystal)" />
      <rect
        x="4.6"
        y="4.6"
        width="54.8"
        height="54.8"
        rx="12.6"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.88"
        strokeWidth="1.2"
      />
      <rect x="13" y="13" width="16.5" height="16.5" rx="4.5" fill="url(#drawerTile1)" />
      <rect x="34.5" y="13" width="16.5" height="16.5" rx="4.5" fill="url(#drawerTile2)" />
      <rect x="13" y="34.5" width="16.5" height="16.5" rx="4.5" fill="url(#drawerTile3)" />
      <rect x="34.5" y="34.5" width="16.5" height="16.5" rx="4.5" fill="url(#drawerTile4)" />
    </svg>
  );
}

export function SettingsAppIcon({ size = 48, className }: AppIconProps) {
  // Authentic macOS anodized aluminum precision gear icon
  const teeth = Array.from({ length: 12 }, (_, idx) => idx * 30);

  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="macSetShell" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="45%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="macSetWell" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="50%" stopColor="#334155" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id="macGearMetal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="42%" stopColor="#d7dee8" />
          <stop offset="78%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="macHubRing" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
        <filter id="gearShadow" x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.4" floodColor="#0f172a" floodOpacity="0.45" />
        </filter>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#macSetShell)" />
      <rect
        x="4.6"
        y="4.6"
        width="54.8"
        height="54.8"
        rx="12.6"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.72"
        strokeWidth="1.15"
      />
      {/* Recessed anodized dial well */}
      <circle cx="32" cy="32" r="23" fill="url(#macSetWell)" />
      <circle cx="32" cy="32" r="22.6" fill="none" stroke="#0f172a" strokeOpacity="0.32" strokeWidth="1" />
      {/* Precision 12-tooth machined aluminum gear */}
      <g filter="url(#gearShadow)">
        {teeth.map((deg) => (
          <rect
            key={deg}
            x="29.4"
            y="10.4"
            width="5.2"
            height="8.4"
            rx="1.5"
            fill="url(#macGearMetal)"
            transform={`rotate(${deg} 32 32)`}
          />
        ))}
        <circle cx="32" cy="32" r="16.8" fill="url(#macGearMetal)" />
        <circle cx="32" cy="32" r="14.2" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="0.9" />
        <circle cx="32" cy="32" r="10.8" fill="url(#macHubRing)" />
        <circle cx="32" cy="32" r="7.2" fill="url(#macGearMetal)" />
        <circle cx="32" cy="32" r="4.1" fill="#334155" />
        {/* 3 delicate radial spokes */}
        {[0, 120, 240].map((deg) => (
          <rect
            key={deg}
            x="30.6"
            y="21.5"
            width="2.8"
            height="8.5"
            rx="1.1"
            fill="url(#macGearMetal)"
            transform={`rotate(${deg} 32 32)`}
          />
        ))}
      </g>
    </svg>
  );
}

export function AuraConsoleDockIcon({ size = 48, className }: AppIconProps) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="consoleBg" x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#2b3764" />
          <stop offset="48%" stopColor="#171f3b" />
          <stop offset="100%" stopColor="#0b1022" />
        </linearGradient>
        <radialGradient id="consoleAuraCyan" cx="24%" cy="18%" r="60%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
          <stop offset="55%" stopColor="#6366f1" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="consoleAuraViolet" cx="80%" cy="84%" r="58%">
          <stop offset="0%" stopColor="#c084fc" stopOpacity="0.28" />
          <stop offset="65%" stopColor="#6366f1" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="consoleTopDome" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="46%" stopColor="#ffffff" stopOpacity="0.03" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="consoleRim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f0f9ff" stopOpacity="0.9" />
          <stop offset="42%" stopColor="#7dd3fc" stopOpacity="0.48" />
          <stop offset="76%" stopColor="#c4b5fd" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.36" />
        </linearGradient>
        <linearGradient id="consolePillTop" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0a84ff" />
        </linearGradient>
        <linearGradient id="consolePillBot" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#c084fc" />
        </linearGradient>
        <linearGradient id="consoleKnob" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#e2ecfb" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <filter id="consoleKnobShadow" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="1.4" stdDeviation="1.3" floodColor="#020617" floodOpacity="0.52" />
        </filter>
      </defs>
      {/* Deep midnight sapphire crystal squircle */}
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#consoleBg)" />
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#consoleAuraCyan)" />
      <rect x="4" y="4" width="56" height="56" rx="13.2" fill="url(#consoleAuraViolet)" />
      {/* Top curved liquid glass dome highlight */}
      <rect x="4" y="4" width="56" height="28" rx="13.2" fill="url(#consoleTopDome)" />
      {/* Prismatic outer glass bevel */}
      <rect
        x="4.6"
        y="4.6"
        width="54.8"
        height="54.8"
        rx="12.6"
        fill="none"
        stroke="url(#consoleRim)"
        strokeWidth="1.2"
      />
      {/* Upper luminous liquid control track + pearl crystal knob */}
      <rect
        x="14"
        y="17.5"
        width="36"
        height="11.5"
        rx="5.75"
        fill="#0f172a"
        fillOpacity="0.55"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="0.9"
      />
      <rect x="14.6" y="18.1" width="27.8" height="10.3" rx="5.15" fill="url(#consolePillTop)" />
      <g filter="url(#consoleKnobShadow)">
        <circle cx="37.6" cy="23.25" r="4.6" fill="url(#consoleKnob)" />
      </g>
      {/* Lower luminous liquid control track + pearl crystal knob */}
      <rect
        x="14"
        y="35"
        width="36"
        height="11.5"
        rx="5.75"
        fill="#0f172a"
        fillOpacity="0.55"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="0.9"
      />
      <rect x="21.6" y="35.6" width="27.8" height="10.3" rx="5.15" fill="url(#consolePillBot)" />
      <g filter="url(#consoleKnobShadow)">
        <circle cx="26.4" cy="40.75" r="4.6" fill="url(#consoleKnob)" />
      </g>
    </svg>
  );
}

export function TrashDockIcon({ size = 48, className }: AppIconProps) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="trashShell" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#b8c4d4" />
          <stop offset="22%" stopColor="#f1f5f9" />
          <stop offset="52%" stopColor="#dfe7f2" />
          <stop offset="78%" stopColor="#c5d0df" />
          <stop offset="100%" stopColor="#8d9cb0" />
        </linearGradient>
        <linearGradient id="trashDepth" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="65%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="trashTopRim" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="35%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id="trashGlassShine" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="56" rx="16.5" ry="3.4" fill="#0f172a" fillOpacity="0.22" />
      <path
        d="M12.5 14 C12.5 10.8 21.2 8.8 32 8.8 C42.8 8.8 51.5 10.8 51.5 14 L46.6 51.2 C46.1 54.4 39.6 56.4 32 56.4 C24.4 56.4 17.9 54.4 17.4 51.2 Z"
        fill="url(#trashShell)"
        stroke="#64748b"
        strokeOpacity="0.42"
        strokeWidth="1.15"
      />
      {/* Frosted glass specular highlight band */}
      <path
        d="M19 19 L22 52 L28.5 53.2 L27 19.5 Z"
        fill="url(#trashGlassShine)"
      />
      <ellipse cx="32" cy="14" rx="19.5" ry="4.8" fill="url(#trashDepth)" />
      <ellipse
        cx="32"
        cy="14"
        rx="19.5"
        ry="4.8"
        fill="none"
        stroke="url(#trashTopRim)"
        strokeWidth="2.3"
      />
      {/* Sculpted macOS vertical flutes */}
      <line x1="20.5" y1="21.5" x2="22.8" y2="51.2" stroke="#64748b" strokeOpacity="0.32" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="26.2" y1="22.5" x2="27.4" y2="52.4" stroke="#64748b" strokeOpacity="0.36" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="32" y1="22.8" x2="32" y2="52.8" stroke="#64748b" strokeOpacity="0.38" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="37.8" y1="22.5" x2="36.6" y2="52.4" stroke="#64748b" strokeOpacity="0.36" strokeWidth="1.75" strokeLinecap="round" />
      <line x1="43.5" y1="21.5" x2="41.2" y2="51.2" stroke="#64748b" strokeOpacity="0.32" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

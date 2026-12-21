export function CloseGlyph() {
  return (
    <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true">
      <path
        d="M1.6 1.6L6.4 6.4M6.4 1.6L1.6 6.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MinimizeGlyph() {
  return (
    <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true">
      <path
        d="M1.4 4H6.6"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MaximizeGlyph({ isMaximized }: { isMaximized?: boolean }) {
  if (isMaximized) {
    return (
      <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true">
        <path
          d="M1.5 4.8H3.4V6.7M6.5 3.2H4.6V1.3"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 8 8" width="7" height="7" aria-hidden="true">
      <path
        d="M2.1 5.9L5.9 2.1M3.6 2.1H5.9V4.4M4.4 5.9H2.1V3.6"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

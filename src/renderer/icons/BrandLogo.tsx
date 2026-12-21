import type { SVGProps } from 'react';

export function BrandLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M12 2.5L20.5 17.5L12 14L3.5 17.5L12 2.5Z"
        fill="currentColor"
        fillOpacity="0.92"
      />
      <path
        d="M12 14L20.5 17.5L12 21.5L3.5 17.5L12 14Z"
        fill="currentColor"
        fillOpacity="0.44"
      />
      <circle cx="12" cy="14" r="1.4" fill="var(--bg-menubar, #fff)" />
    </svg>
  );
}

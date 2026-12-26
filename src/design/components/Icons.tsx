import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { readonly size?: number | undefined };

function baseProps({ size = 24, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
    ...rest,
  };
}

export function LogoMark({ size = 32, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <defs>
        <linearGradient
          id="physia-logo-a"
          x1="4"
          y1="4"
          x2="28"
          y2="28"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="var(--lab-waves)" />
          <stop offset="0.5" stopColor="var(--lab-gravity)" />
          <stop offset="1" stopColor="var(--lab-fluids)" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="13.5" fill="url(#physia-logo-a)" opacity="0.16" />
      <ellipse
        cx="16"
        cy="16"
        rx="12"
        ry="5.4"
        stroke="url(#physia-logo-a)"
        strokeWidth="1.8"
        transform="rotate(-28 16 16)"
      />
      <ellipse
        cx="16"
        cy="16"
        rx="12"
        ry="5.4"
        stroke="url(#physia-logo-a)"
        strokeWidth="1.8"
        transform="rotate(28 16 16)"
      />
      <circle cx="16" cy="16" r="3.2" fill="url(#physia-logo-a)" />
      <circle cx="25.5" cy="9.8" r="1.6" fill="var(--lab-mechanics)" />
    </svg>
  );
}

export function IconPlay({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="M8 5.5 18.5 12 8 18.5V5.5Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconLearn({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H11v15H6.5A2.5 2.5 0 0 0 4 21.5v-15Z" />
      <path d="M20 6.5A2.5 2.5 0 0 0 17.5 4H13v15h4.5a2.5 2.5 0 0 1 2.5 2.5v-15Z" />
      <path d="M16.5 9.5 20 7" />
    </svg>
  );
}

export function IconBuild({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4.3 7.6 7.7 4.3 7.7-4.3" />
      <path d="M12 11.9V21" />
      <path d="M8.2 5.2 16 9.6" />
    </svg>
  );
}

export function IconHome({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="M4 11.2 12 4l8 7.2" />
      <path d="M6.5 9.5V20h11V9.5" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

export function IconSettings({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="M4 7h10" />
      <path d="M18 7h2" />
      <circle cx="16" cy="7" r="2" />
      <path d="M4 12h4" />
      <path d="M12 12h8" />
      <circle cx="10" cy="12" r="2" />
      <path d="M4 17h12" />
      <path d="M20 17h0" />
      <circle cx="18" cy="17" r="2" />
    </svg>
  );
}

export function IconAbout({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <circle cx="12" cy="7.6" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconLanguage({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.5 12h17" />
      <path d="M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9Z" />
    </svg>
  );
}

export function IconClose({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function IconArrowBack({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })} className="icon-directional">
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </svg>
  );
}

export function IconArrowForward({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })} className="icon-directional">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export function IconRefresh({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="M20 11a8 8 0 0 0-14.6-4.4L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.6 4.4L20 16" />
      <path d="M20 20v-4h-4" />
    </svg>
  );
}

export function IconCopy({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
    </svg>
  );
}

export function IconCheck({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function IconWarning({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="M12 4 21 19.5H3L12 4Z" />
      <path d="M12 9.5v4.5" />
      <circle cx="12" cy="16.7" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconSearch({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

export function IconTelegram({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <path d="m21 4-3.2 15.2-5.3-3.9-3 2.8.4-5.1L20 5.2 7.4 11.4 3 9.9 21 4Z" />
    </svg>
  );
}

export function IconPause({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconMore({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconChevron({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })} className="icon-chevron">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function IconOrbit({ size, ...rest }: IconProps) {
  return (
    <svg {...baseProps({ size, ...rest })}>
      <circle cx="12" cy="12" r="3" />
      <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-24 12 12)" />
      <circle cx="19" cy="7.4" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Play/pause icon morph driven by state class (transform/opacity only). */
export function PlayPauseIcon({
  playing,
  size = 20,
}: {
  readonly playing: boolean;
  readonly size?: number;
}) {
  return (
    <span className={`icon-morph${playing ? ' icon-morph--playing' : ''}`} aria-hidden="true">
      <span className="icon-morph__layer icon-morph__layer--play">
        <IconPlay size={size} />
      </span>
      <span className="icon-morph__layer icon-morph__layer--pause">
        <IconPause size={size} />
      </span>
    </span>
  );
}

/** Orbit spinner for lazy lab loading (static ring under reduced motion). */
export function OrbitSpinner({ size = 28 }: { readonly size?: number }) {
  return (
    <span className="orbit-spinner" style={{ width: size, height: size }} aria-hidden="true">
      <IconOrbit size={size} />
    </span>
  );
}

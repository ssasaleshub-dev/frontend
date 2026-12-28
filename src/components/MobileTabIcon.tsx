import React from 'react';

/** Modern tab icons for the phone bottom bar: outline when idle, solid when selected (like Instagram). */
const CUT = 'var(--tab-cut, #fff)';

export default function MobileTabIcon({ id, active, size = 26 }: { id: string; active: boolean; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  const fill = active ? 'currentColor' : 'none';

  switch (id) {
    case 'dashboards':
      return (
        <svg {...common}>
          <path d="M3.5 10.6 12 3.5l8.5 7.1V19a1.5 1.5 0 0 1-1.5 1.5h-3.5v-5.2a1.5 1.5 0 0 0-1.5-1.5h-4a1.5 1.5 0 0 0-1.5 1.5v5.2H5A1.5 1.5 0 0 1 3.5 19z" fill={fill} />
        </svg>
      );
    case 'leads':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.4" fill={fill} />
          <path d="M2.8 20c0-3.4 2.8-6 6.2-6s6.2 2.6 6.2 6z" fill={fill} />
          <path d="M15.6 4.9a3.2 3.2 0 0 1 0 6.2" />
          <path d="M18 14.3c1.9.8 3.2 2.6 3.2 4.7" />
        </svg>
      );
    case 'board':
      return (
        <svg {...common}>
          <rect x="3.5" y="4" width="4.8" height="16" rx="1.6" fill={fill} />
          <rect x="9.6" y="4" width="4.8" height="11" rx="1.6" fill={fill} />
          <rect x="15.7" y="4" width="4.8" height="13.5" rx="1.6" fill={fill} />
        </svg>
      );
    case 'weekly-report':
      return (
        <svg {...common}>
          <rect x="4" y="3.5" width="16" height="17" rx="3" fill={fill} />
          <path d="M8.5 16.5v-3M12 16.5v-8M15.5 16.5v-5" stroke={active ? CUT : 'currentColor'} />
        </svg>
      );
    case 'campaigns':
      return (
        <svg {...common}>
          <path d="M3.5 10.2v3.6a1.6 1.6 0 0 0 1.6 1.6H8l6.4 3.9V4.7L8 8.6H5.1a1.6 1.6 0 0 0-1.6 1.6z" fill={fill} />
          <path d="M8.2 15.5l1.1 4.2a1 1 0 0 0 1 .8h.9a.8.8 0 0 0 .8-1l-.8-3.1" />
          <path d="M17.6 9.2a4 4 0 0 1 0 5.6" />
          <path d="M20 6.8a7.4 7.4 0 0 1 0 10.4" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...common}>
          <path d="M12 3.2c-5 0-8.8 3.4-8.8 7.8 0 2.3 1 4.3 2.7 5.7L5.2 20.8l4.1-2.1c.9.2 1.8.3 2.7.3 5 0 8.8-3.4 8.8-7.8S17 3.2 12 3.2z" fill={fill} />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="3.2" fill={fill} />
          <path d="M3.5 10h17" stroke={active ? CUT : 'currentColor'} />
          <path d="M8 3v3.6M16 3v3.6" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" fill={fill} />
          <circle cx="12" cy="10" r="3" stroke={active ? CUT : 'currentColor'} fill={active ? CUT : 'none'} />
          <path d="M6.3 18.2c1.5-2.2 3.4-3.1 5.7-3.1s4.2.9 5.7 3.1" stroke={active ? CUT : 'currentColor'} />
        </svg>
      );
    default:
      return null;
  }
}

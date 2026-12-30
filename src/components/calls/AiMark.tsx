import { useId } from 'react';

/** The sign of SSA's AI: a green star with a small golden one. */
export default function AiMark({ size = 16, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className} style={{ stroke: 'none' }}>
      <defs>
        <linearGradient id={id} x1="2" y1="22" x2="19" y2="5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#00843d" />
          <stop offset=".55" stopColor="#12b76a" />
          <stop offset="1" stopColor="#f5b800" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M10 4c.9 5.9 3.1 8.1 9 9-5.9 .9-8.1 3.1-9 9-.9-5.9-3.1-8.1-9-9 5.9-.9 8.1-3.1 9-9Z" />
      <path fill="#f5b800" d="M19 1c.4 2.7 1.3 3.6 4 4-2.7.4-3.6 1.3-4 4-.4-2.7-1.3-3.6-4-4 2.7-.4 3.6-1.3 4-4Z" />
    </svg>
  );
}

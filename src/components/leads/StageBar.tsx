import { useEffect, useRef } from 'react';
import { CANONICAL_LEAD_STATUSES } from '../../config/constants';

/** How far a lead is, as the arrows of the staff's lead page. Only to look at: nothing to press. */
export default function StageBar({ status }: { status?: string | null }) {
  const bar = useRef<HTMLOListElement | null>(null);
  const at = Math.max(0, CANONICAL_LEAD_STATUSES.findIndex((s) => s.value === (status || '').toUpperCase()));
  const lost = CANONICAL_LEAD_STATUSES[at].value === 'LOST';

  // On a phone the bar is wider than the screen; bring the lead's stage into view without moving the page
  useEffect(() => {
    const row = bar.current;
    const now = row?.querySelector<HTMLElement>('.cur');
    if (row && now) row.scrollLeft = now.offsetLeft - row.offsetLeft - (row.clientWidth - now.offsetWidth) / 2;
  }, [at]);

  return (
    <ol ref={bar} aria-label="Stage" className="lead-stages">
      {CANONICAL_LEAD_STATUSES.map((s, i) => {
        const done = i < at && !lost;
        const now = i === at;
        return (
          <li key={s.value} aria-current={now ? 'step' : undefined} className={['st', done && 'done', now && 'cur', now && lost && 'lost'].filter(Boolean).join(' ')}>
            {done ? '✓ ' : ''}
            {s.label}
          </li>
        );
      })}
    </ol>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import brandLogo from '../assets/brand-logo.jpg';
import type { NotificationEntry } from '../utils/notificationText';
import { formatIndianDate } from '../utils/dateTimeUtils';
import { firstLetter } from '../utils/plainName';

/* The picture in front of a notification, drawn in the colours of the SSA logo:
   a small SSA logo tile with the initials for a lead, a speech bubble for a chat, a calendar page for a reminder, a ring for the timeline */

const GREEN = '#04884a';
const YELLOW = '#ffe01a';

/** Two letters for "Anu Kumar". Tamil and other wide letters: one, as two do not fit */
function initials(name: string) {
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => firstLetter(word));
  return letters.every((l) => /^[A-Z0-9]$/.test(l)) ? letters.join('') : letters[0];
}

function Letters({ x, y, size, color, children }: { x: number; y: number; size: number; color: string; children: string }) {
  return <text x={x} y={y} fontSize={size} fontWeight={800} textAnchor="middle" fill={color}>{children}</text>;
}

/** Glass as on the iPhone: light runs along the edge and is brightest at two corners, a second thin edge inside it,
    a soft glow in the glass and a shadow in its own colour */
const EDGE_LIGHT = 'conic-gradient(from -45deg, rgba(255,255,255,.74), rgba(255,255,255,.24) 16% 34%, rgba(255,255,255,.74) 50%, rgba(255,255,255,.24) 66% 84%, rgba(255,255,255,.74))';
const GLASS: CSSProperties = {
  border: '1.2px solid transparent',
  background: `radial-gradient(70% 55% at 50% 0, rgba(255,255,255,.32), rgba(255,255,255,0)) padding-box, linear-gradient(#16a463, ${GREEN}) padding-box, ${EDGE_LIGHT} border-box, #1f9f62 border-box`,
  boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,.12), inset 0 0 8px rgba(190,255,215,.45), 0 5px 12px -3px rgba(4,110,60,.5)',
  textShadow: '0 1px 1.5px rgba(0,60,30,.45)',
};

/** The green tile of the SSA logo, in glass; what stands in it is yellow */
export function GlassTile({ children }: { children: ReactNode }) {
  return (
    <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[12px] m-px" style={{ ...GLASS, color: YELLOW }} aria-hidden="true">
      {children}
    </span>
  );
}

/** The initials in a tile. Several leads: more tiles behind it */
function LeadTile({ names }: { names: string[] }) {
  const several = names.length > 1;
  const letters = several ? initials(`${firstLetter(names[0])} ${firstLetter(names[1])}`) : initials(names[0]);
  const text = <b className="font-extrabold leading-none" style={{ fontSize: letters.length === 1 ? 19 : /^[MW]{2}$/.test(letters) ? 14 : 16 }}>{letters}</b>;
  if (!several) return <GlassTile>{text}</GlassTile>;
  return (
    <span className="relative h-[44px] w-[44px] shrink-0" style={{ color: YELLOW }} aria-hidden="true">
      <span className="absolute left-[10px] top-0 h-[20px] w-[24px] rounded-[6px] opacity-35" style={GLASS} />
      <span className="absolute left-[6px] top-[3.5px] h-[20px] w-[32px] rounded-[8px] opacity-60" style={GLASS} />
      <span className="absolute left-[2px] top-[7.5px] grid h-[36px] w-[40px] place-items-center rounded-[12px]" style={GLASS}>{text}</span>
    </span>
  );
}

function drawing({ item, kind, names }: NotificationEntry) {
  const type = String(item.type || '');
  if (kind === 'chat') {
    return (
      <>
        <path d="M14 4h16a12 12 0 0 1 12 12v8a12 12 0 0 1-12 12H19l-8.5 6.5c-.8.6-1.8 0-1.8-1V34.7A12 12 0 0 1 2 24v-8A12 12 0 0 1 14 4z" fill={YELLOW} />
        <Letters x={22} y={25} size={14} color="#0a4f2d">{initials(names[0])}</Letters>
      </>
    );
  }
  if (kind === 'reminder') {
    return (
      <>
        <rect x="4" y="5" width="36" height="36" rx="8" fill="#fff" stroke="#000" strokeOpacity=".16" />
        <path d="M4 13a8 8 0 0 1 8-8h20a8 8 0 0 1 8 8v3H4z" fill={GREEN} />
        <path d="M14 2.5v6M30 2.5v6" stroke={YELLOW} strokeWidth="2.6" strokeLinecap="round" />
        <Letters x={22} y={35} size={17} color="#0f2e1e">{formatIndianDate(item.scheduledFor || item.createdAt).split(' ')[0]}</Letters>
      </>
    );
  }
  const percent = Number(type.match(/^CLOSING_MILESTONE_(\d+)$/)?.[1] || 0);
  if (percent) {
    return (
      <>
        <circle cx="22" cy="22" r="18.5" fill="none" stroke={GREEN} strokeOpacity=".25" strokeWidth="5" />
        <circle cx="22" cy="22" r="18.5" fill="none" stroke={percent < 100 ? GREEN : '#d92d20'} strokeWidth="5" strokeLinecap="round" pathLength={100} strokeDasharray={`${percent} 100`} transform="rotate(-90 22 22)" />
        <Letters x={22} y={26} size={percent < 100 ? 12 : 10.5} color="currentColor">{`${percent}%`}</Letters>
      </>
    );
  }
  return null;
}

export default function NotificationPicture({ entry }: { entry: NotificationEntry }) {
  if (entry.kind === 'lead') return <LeadTile names={entry.names} />;
  if (entry.item.type === 'CALL') {
    return (
      <GlassTile>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg>
      </GlassTile>
    );
  }
  const picture = drawing(entry);
  if (!picture) return <img src={brandLogo} alt="" className="h-[44px] w-[44px] shrink-0 rounded-[12px] object-cover" />;
  return <svg viewBox="0 0 44 44" className="h-[44px] w-[44px] shrink-0 overflow-visible text-slate-900" aria-hidden="true">{picture}</svg>;
}

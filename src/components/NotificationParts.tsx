import React from 'react';
import { Bell, Check, Mail, Trash2 } from 'lucide-react';
import type { NotificationItem } from '../services/reminderNotificationService';
import { formatIndianDateTime } from '../utils/dateTimeUtils';
import { shortAgo, type NotificationEntry, type NotificationFilter } from '../utils/notificationText';
import NotificationPicture, { GlassTile } from './NotificationPicture';

/* The pieces shared by the notifications side panel (computers) and the Notifications page (phones) */

/* ---------- One notification ---------- */

const ROUND_BUTTON = 'grid h-[30px] w-[30px] place-items-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer';

interface NotificationRowProps {
  entry: NotificationEntry;
  onOpen: (item: NotificationItem) => void;
  onRead: (item: NotificationItem, e: React.MouseEvent) => void;
  /** A read one can be made unread again */
  onUnread?: (item: NotificationItem, e: React.MouseEvent) => void;
  onDelete: (item: NotificationItem, e: React.MouseEvent) => void;
}

/** Picture, one sentence and the time. Unread: dark text and a coloured time, as in a chat list; read: grey.
    With a mouse or the keyboard the time makes room for the buttons. */
export function NotificationRow({ entry, onOpen, onRead, onUnread, onDelete }: NotificationRowProps) {
  const { item, names, more, text } = entry;
  const markUnread = item.isRead ? onUnread : undefined;
  return (
    <div
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(item);
      }}
      className="group flex min-h-[60px] cursor-pointer items-center gap-[14px] rounded-xl px-[12px] py-[8px] hover:bg-slate-50"
    >
      <NotificationPicture entry={entry} />
      <p title={formatIndianDateTime(item.createdAt)} className={`min-w-0 flex-1 break-words text-[14px] leading-[18px] ${item.isRead ? 'text-slate-500' : 'text-slate-900'}`}>
        {!item.isRead && <span className="sr-only">Unread: </span>}
        {names.map((name, n) => (
          <React.Fragment key={n}>
            {n > 0 && (n === names.length - 1 && !more ? ' and ' : ', ')}
            <b className={item.isRead ? 'font-medium text-slate-700' : 'font-semibold'}>{name}</b>
          </React.Fragment>
        ))}
        {more > 0 && ` and ${more} ${more === 1 ? 'other' : 'others'}`} {text}
      </p>
      <span className="flex shrink-0 items-center justify-end [@media(hover:hover)]:min-w-[60px]">
        <span className={`whitespace-nowrap text-[13px] tabular-nums group-hover:hidden group-focus-visible:hidden group-has-focus-visible:hidden ${item.isRead ? 'text-slate-500' : 'font-semibold text-[#007aff]'}`}>
          {shortAgo(item.createdAt)}
        </span>
        <span className="hidden group-hover:flex group-focus-visible:flex group-has-focus-visible:flex">
          {!item.isRead && (
            <button type="button" title="Mark as read" aria-label="Mark as read" onClick={(e) => onRead(item, e)} className={ROUND_BUTTON}>
              <Check size={16} />
            </button>
          )}
          {markUnread && (
            <button type="button" title="Mark as unread" aria-label="Mark as unread" onClick={(e) => markUnread(item, e)} className={ROUND_BUTTON}>
              <Mail size={15} />
            </button>
          )}
          <button type="button" title="Delete" aria-label="Delete" onClick={(e) => onDelete(item, e)} className={ROUND_BUTTON}>
            <Trash2 size={15} />
          </button>
        </span>
      </span>
    </div>
  );
}

/* ---------- Above and around the list ---------- */

export const GREY_BUTTON = 'h-8 shrink-0 rounded-lg bg-slate-100 px-4 text-[14px] font-semibold text-slate-900 hover:bg-slate-200 cursor-pointer';

const FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'lead', label: 'New leads' },
  { value: 'reminder', label: 'Reminders' },
  { value: 'chat', label: 'Chat' },
  { value: 'other', label: 'Others' },
];

/** All, Unread, and the kinds that are in the list */
export function NotificationFilters({ entries, filter, onChange, className }: {
  entries: NotificationEntry[];
  filter: NotificationFilter;
  onChange: (filter: NotificationFilter) => void;
  className: string;
}) {
  const unread = entries.filter((e) => !e.item.isRead).length;
  const chips = FILTERS.filter((f) => f.value === 'all' || f.value === 'unread' || f.value === filter || entries.some((e) => e.kind === f.value));
  return (
    <div className={`flex gap-2 overflow-x-auto ${className}`} style={{ scrollbarWidth: 'none' }}>
      {chips.map((f) => (
        <button
          key={f.value}
          type="button"
          aria-pressed={filter === f.value}
          onClick={() => onChange(f.value)}
          className={`h-[34px] shrink-0 rounded-full border px-[15px] text-[13px] font-semibold text-slate-900 cursor-pointer ${
            filter === f.value ? 'border-transparent bg-slate-200/70' : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          {f.label}
          {f.value === 'unread' && unread > 0 && <span className="ml-1.5 font-normal tabular-nums text-slate-500">{unread}</span>}
        </button>
      ))}
    </div>
  );
}

/** Alerts are not allowed in this browser yet: ask for them */
export function AlertsOffRow({ onAllow }: { onAllow: () => void }) {
  return (
    <div className="flex items-center gap-[14px] px-[12px] py-[8px]">
      <GlassTile><Bell size={22} fill="currentColor" /></GlassTile>
      <p className="min-w-0 flex-1 text-[14px] leading-[18px] text-slate-900">
        <b className="font-semibold">Alerts</b> are off. Turn them on to hear about call-backs and tasks.
      </p>
      <button type="button" onClick={onAllow} className={GREY_BUTTON}>Allow</button>
    </div>
  );
}

/** One heading ("Today") with its notifications; a thin line divides it from the one above. */
export function NotificationSection({ label, first, onReadAll, children }: {
  label: string;
  first: boolean;
  /** Something is unread: the first heading offers to mark everything as read */
  onReadAll?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className={first ? 'pt-2' : 'mt-3 border-t border-slate-200 pt-4'}>
      <div className="mb-1.5 flex items-center justify-between gap-3 px-[12px]">
        <h3 className="text-[16px] font-bold leading-6 text-slate-900">{label}</h3>
        {first && onReadAll && (
          <button type="button" onClick={onReadAll} className="text-[13px] font-semibold text-[#007aff] hover:underline cursor-pointer">
            Mark all as read
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

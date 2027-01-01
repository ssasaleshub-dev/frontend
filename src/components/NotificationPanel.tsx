import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { NotificationItem } from '../services/reminderNotificationService';
import { notificationEntry, notificationSections, type NotificationFilter } from '../utils/notificationText';
import { AlertsOffRow, GREY_BUTTON, NotificationFilters, NotificationRow, NotificationSection } from './NotificationParts';

interface NotificationPanelProps {
  notifications: NotificationItem[];
  /** Alerts are not allowed yet: ask for them */
  onAllowAlerts?: () => void;
  onOpen: (item: NotificationItem) => void;
  onRead: (id: string, e: React.MouseEvent) => void;
  onDelete: (id: string, e: React.MouseEvent) => void;
  onReadAll: () => void;
  onSeeAll: () => void;
  onClose: () => void;
}

/** Computers: all notifications on the right side of the page, as on Instagram: nothing is dimmed and the page
    beside it keeps working. Phones have NotificationsPage. */
export default function NotificationPanel({ notifications, onAllowAlerts, onOpen, onRead, onDelete, onReadAll, onSeeAll, onClose }: NotificationPanelProps) {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const entries = useMemo(() => notifications.map(notificationEntry), [notifications]);
  const sections = notificationSections(entries, filter);
  const hasUnread = notifications.some((n) => !n.isRead);

  const box = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    // A press on the page closes the panel, and still does what it does there
    const onPress = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      const at = document.activeElement;
      if (e.key === 'Escape' && (at === document.body || box.current?.contains(at))) close.current();
    };
    document.addEventListener('pointerdown', onPress);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('keydown', onKey);
      if (document.activeElement === document.body) before?.focus?.();
    };
  }, []);

  return createPortal(
    <aside
      ref={box}
      tabIndex={-1}
      aria-label="Notifications"
      className="fixed inset-y-0 right-0 z-[60] flex w-[460px] flex-col border-l border-slate-200 bg-white outline-none transition-transform duration-200 ease-out starting:translate-x-full motion-reduce:transition-none"
    >
      <button type="button" aria-label="Close" onClick={onClose} className="absolute right-2.5 top-2.5 z-10 grid h-10 w-10 place-items-center rounded-full text-slate-900 hover:bg-slate-100 cursor-pointer">
        <X size={24} strokeWidth={1.75} />
      </button>
      <div className="shrink-0 pt-[40px]">
        <h2 className="px-[40px] text-[24px] font-bold leading-[30px] text-slate-900">Notifications</h2>
        <NotificationFilters entries={entries} filter={filter} onChange={setFilter} className="px-[40px] pb-2 pt-[16px]" />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[28px] pb-8">
        {onAllowAlerts && <AlertsOffRow onAllow={onAllowAlerts} />}

        {sections.length === 0 && (
          <p className="py-16 text-center text-[14px] text-slate-500">{filter === 'unread' ? 'You have read everything.' : 'No notifications.'}</p>
        )}

        {sections.map((section, i) => (
          <NotificationSection key={section.label} label={section.label} first={i === 0} onReadAll={hasUnread ? onReadAll : undefined}>
            {section.entries.map((entry) => (
              <NotificationRow
                key={entry.item.id}
                entry={entry}
                onOpen={onOpen}
                onRead={(item, e) => onRead(item.id, e)}
                onDelete={(item, e) => onDelete(item.id, e)}
              />
            ))}
          </NotificationSection>
        ))}

        <div className="px-[12px] pt-5">
          <button type="button" onClick={onSeeAll} className={`${GREY_BUTTON} w-full`}>View all notifications</button>
        </div>
      </div>
    </aside>,
    document.body
  );
}

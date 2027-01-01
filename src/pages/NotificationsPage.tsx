import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import reminderNotificationService, {
  NotificationItem,
} from '../services/reminderNotificationService';
import pushNotificationService from '../services/pushNotificationService';
import { AlertsOffRow, NotificationFilters, NotificationRow, NotificationSection } from '../components/NotificationParts';
import { STORAGE_KEYS } from '../config/constants';
import { loadUserSettings, saveUserSetting } from '../services/userSettings';
import { resolveNotificationTarget } from '../utils/notificationNavigation';
import { notificationEntry, notificationSections, type NotificationFilter } from '../utils/notificationText';

const SWIPE_ACTION_PX = 80;
const SWIPE_MAX_PX = 130;
const SWIPE_LABEL = "absolute inset-y-px flex w-1/2 items-center px-[22px] text-[13px] font-semibold text-white";

/** A row that slides: right reveals "Pin", left reveals "Delete"; letting go past the line does it. */
function SwipeRow({
  pinned,
  onPin,
  onDelete,
  children,
}: {
  pinned: boolean;
  onPin: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const [snap, setSnap] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const horizontal = useRef<boolean | null>(null);
  const moved = useRef(false);

  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY };
    horizontal.current = null;
    moved.current = false;
    setSnap(false);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!start.current) return;
    const t = e.touches[0];
    const mx = t.clientX - start.current.x;
    const my = t.clientY - start.current.y;
    if (horizontal.current === null) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      horizontal.current = Math.abs(mx) > Math.abs(my) * 1.5;
    }
    if (!horizontal.current) return;
    moved.current = true;
    setDx(Math.max(-SWIPE_MAX_PX, Math.min(SWIPE_MAX_PX, mx)));
  };
  const onTouchEnd = () => {
    const done = dx;
    start.current = null;
    if (done) setSnap(true);
    setDx(0);
    if (done >= SWIPE_ACTION_PX) onPin();
    else if (done <= -SWIPE_ACTION_PX) onDelete();
  };

  return (
    <div className="relative -mx-[4px] overflow-hidden">
      {(dx !== 0 || snap) && (
        <>
          <div className={`${SWIPE_LABEL} left-0 justify-start bg-[#ff9f0a]`}>{pinned ? "Unpin" : "Pin"}</div>
          <div className={`${SWIPE_LABEL} right-0 justify-end bg-[#ff3b30]`}>Delete</div>
        </>
      )}
      <div
        className={`relative touch-pan-y bg-white px-[4px] ${snap ? "transition-transform duration-[180ms] ease-out" : ""}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget) setSnap(false);
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onClickCapture={(e) => {
          // A swipe must not also open the notification
          if (moved.current) {
            e.stopPropagation();
            e.preventDefault();
            moved.current = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

const pinnedKey = () => {
  try {
    return `ssa_pinned_notifs:${String(JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) || "null")?.login || "").toLowerCase()}`;
  } catch {
    return "ssa_pinned_notifs";
  }
};

export default function NotificationsPage() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  // Pinned notifications stay at the top; the list is kept in the person's account so it follows them
  const [pinned, setPinned] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(pinnedKey()) || "[]");
      return Array.isArray(saved) ? saved.map(String) : [];
    } catch {
      return [];
    }
  });
  const [showWebPushBanner, setShowWebPushBanner] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<any>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 1600);
  }, []);

  useEffect(() => {
    loadUserSettings().then((all) => {
      if (Array.isArray(all?.pinned_notifications)) {
        const fromServer = all.pinned_notifications.map(String);
        setPinned(fromServer);
        localStorage.setItem(pinnedKey(), JSON.stringify(fromServer));
      }
    });
  }, []);

  const togglePin = useCallback(
    (id: string) => {
      setPinned((prev) => {
        const key = String(id);
        const next = prev.includes(key) ? prev.filter((p) => p !== key) : [key, ...prev];
        localStorage.setItem(pinnedKey(), JSON.stringify(next));
        saveUserSetting("pinned_notifications", next);
        showToast(prev.includes(key) ? "Unpinned" : "Pinned");
        return next;
      });
    },
    [showToast]
  );

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        setShowWebPushBanner(true);
      }
    }
  }, []);

  const handleEnableWebPush = async () => {
    const granted = await pushNotificationService.requestWebPushPermission();
    if (granted || Notification.permission === 'granted') {
      setShowWebPushBanner(false);
      showToast('Notifications enabled');
    }
  };

  const loadNotifications = useCallback(async () => {
    try {
      const list = await reminderNotificationService.fetchNotifications();
      if (list && list.length > 0) {
        setNotifications(list);
      } else {
        const enriched = await reminderNotificationService.populateFromRecentLeadsAndEvents([]);
        setNotifications(enriched);
      }
    } catch (e) {
      console.warn('Failed to fetch notifications:', e);
      const cached = reminderNotificationService.getCachedNotifications();
      if (cached && cached.length > 0) {
        setNotifications(cached);
      } else {
        reminderNotificationService.populateFromRecentLeadsAndEvents([]).then(setNotifications);
      }
    }
  }, []);

  useEffect(() => {
    loadNotifications();

    const handleUpdate = () => {
      setNotifications(reminderNotificationService.getCachedNotifications());
    };

    window.addEventListener('ssa_notifications_updated', handleUpdate);
    return () => {
      window.removeEventListener('ssa_notifications_updated', handleUpdate);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [loadNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const handleToggleRead = async (item: NotificationItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const newRead = !item.isRead;
    setNotifications((prev) =>
      prev.map((n) => {
        if (String(n.id) === String(item.id) || reminderNotificationService.isSameNotification(n, item)) {
          return { ...n, isRead: newRead };
        }
        return n;
      })
    );
    if (newRead) {
      await reminderNotificationService.markAsRead(item.id);
      showToast('Marked as read');
    } else {
      await reminderNotificationService.markAsUnread(item.id);
      showToast('Marked as unread');
    }
  };

  const handleDelete = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const target = notifications.find((n) => String(n.id) === String(id));
    setNotifications((prev) =>
      prev.filter((n) => {
        if (String(n.id) === String(id)) return false;
        if (target && reminderNotificationService.isSameNotification(n, target)) return false;
        return true;
      })
    );
    await reminderNotificationService.deleteNotification(id);
    showToast('Notification deleted');
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await reminderNotificationService.markAllAsRead();
    showToast('All marked as read');
  };

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => {
          if (String(n.id) === String(item.id) || reminderNotificationService.isSameNotification(n, item)) {
            return { ...n, isRead: true };
          }
          return n;
        })
      );
      // Saved on the server in the background: the lead opens without waiting for it
      reminderNotificationService.markAsRead(item.id).catch(() => {});
    }

    const target = resolveNotificationTarget(item);
    if (target) {
      navigate(target.path, {
        state: { fromNotification: true, searchName: target.searchName },
      });
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/leads');
    }
  };

  const entries = useMemo(() => notifications.map(notificationEntry), [notifications]);
  const sections = notificationSections(entries, filter, pinned);

  // The same look as the side panel on computers
  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto w-full max-w-[680px] pb-28 pt-[14px] md:pb-10 md:pt-8">
        <div className="flex items-center gap-1 pl-[6px] pr-[16px]">
          <button
            type="button"
            aria-label="Back"
            onClick={handleBack}
            className="grid h-[40px] w-[36px] shrink-0 place-items-center rounded-full text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            <ChevronLeft size={26} />
          </button>
          <h1 className="text-[24px] font-bold leading-[30px] text-slate-900">Notifications</h1>
        </div>
        <NotificationFilters entries={entries} filter={filter} onChange={setFilter} className="px-[16px] pb-2 pt-[12px]" />

        <div className="px-[4px]">
          {showWebPushBanner && <AlertsOffRow onAllow={handleEnableWebPush} />}

          {sections.length === 0 && (
            <p className="py-20 text-center text-[14px] text-slate-500">{filter === 'unread' ? 'You have read everything.' : 'No notifications.'}</p>
          )}

          {sections.map((section, i) => (
            <NotificationSection key={section.label} label={section.label} first={i === 0} onReadAll={unreadCount > 0 ? handleMarkAllRead : undefined}>
              {section.entries.map((entry) => {
                const id = String(entry.item.id);
                return (
                  <SwipeRow key={id} pinned={pinned.includes(id)} onPin={() => togglePin(id)} onDelete={() => handleDelete(id)}>
                    <NotificationRow
                      entry={entry}
                      onOpen={handleNotificationClick}
                      onRead={handleToggleRead}
                      onUnread={handleToggleRead}
                      onDelete={(item, e) => handleDelete(item.id, e)}
                    />
                  </SwipeRow>
                );
              })}
            </NotificationSection>
          ))}
        </div>
      </div>

      <div
        role="status"
        className={`pointer-events-none fixed bottom-[92px] left-1/2 z-[9999] -translate-x-1/2 rounded-full bg-[#242526] px-4 py-2 text-[13px] text-white transition-opacity duration-200 md:bottom-6 ${toastMsg ? 'opacity-100' : 'opacity-0'}`}
      >
        {toastMsg}
      </div>
    </div>
  );
}

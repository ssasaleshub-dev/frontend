import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { AppleBellIcon } from './icons/BrandIcons';
import NotificationPanel from './NotificationPanel';
import { afterFirstPage } from '../firstPage';
import { useAlert } from '../context/AlertContext';
import playIPhoneNotificationSound from '../utils/appleSound';
import reminderNotificationService, {
  NotificationItem,
} from '../services/reminderNotificationService';
import { resolveNotificationTarget } from '../utils/notificationNavigation';

export default function NotificationBell() {
  const { showAlert } = useAlert();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [hasPermission, setHasPermission] = useState<boolean>(
    typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  );
  const navigate = useNavigate();

  const isNative = Capacitor.isNativePlatform();
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isNative || window.innerWidth < 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  });

  useEffect(() => {
    const handleResize = () => {
      const mobile = isNative || window.innerWidth < 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      setIsMobileScreen(mobile);
      if (mobile) {
        setIsOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isNative]);

  const loadNotifications = async () => {
    const list = await reminderNotificationService.fetchNotifications();
    setNotifications(list);
  };

  useEffect(() => {
    const cancel = afterFirstPage(() => loadNotifications());

    const handleUpdate = () => {
      setNotifications(reminderNotificationService.getCachedNotifications());
    };

    window.addEventListener('ssa_notifications_updated', handleUpdate);
    return () => {
      cancel();
      window.removeEventListener('ssa_notifications_updated', handleUpdate);
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleRequestPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showAlert({
        title: 'Notifications Not Supported',
        message: 'Your browser or device does not support desktop notifications.',
      });
      return;
    }

    if (Notification.permission === 'denied') {
      showAlert({
        title: 'Notifications Blocked by Browser',
        message:
          'Your browser is currently blocking notifications for this site.\n\nTo enable alerts:\n1. Click the Tune / Padlock icon on the left of your browser address bar.\n2. Change "Notifications" from "Block" to "Allow".\n3. Reload the page.',
      });
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        setHasPermission(true);
        playIPhoneNotificationSound();
        try {
          new Notification('SSA CRM Desktop Alerts Enabled', {
            body: 'You will now receive desktop alerts for candidate callbacks and messages.',
            icon: '/brand-logo.jpg',
            badge: '/brand-logo.jpg',
          });
        } catch {
          // fallback
        }
        showAlert({
          title: 'Desktop Alerts Activated',
          message: 'Desktop notifications have been successfully enabled! A test notification was sent.',
          icon: 'success',
        });
      } else {
        setHasPermission(false);
        showAlert({
          title: 'Permission Denied',
          message:
            'You chose not to allow notifications. To enable alerts later, click the lock icon in your browser address bar and set Notifications to "Allow".',
        });
      }
    } catch (err: any) {
      console.warn('Notification permission error:', err);
    }
  };

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const target = notifications.find((n) => String(n.id) === String(id));
    setNotifications((prev) =>
      prev.map((n) => {
        if (String(n.id) === String(id) || (target && reminderNotificationService.isSameNotification(n, target))) {
          return { ...n, isRead: true };
        }
        return n;
      })
    );
    await reminderNotificationService.markAsRead(id);
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await reminderNotificationService.markAllAsRead();
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = notifications.find((n) => String(n.id) === String(id));
    setNotifications((prev) =>
      prev.filter((n) => {
        if (String(n.id) === String(id)) return false;
        if (target && reminderNotificationService.isSameNotification(n, target)) return false;
        return true;
      })
    );
    await reminderNotificationService.deleteNotification(id);
  };

  const handleBellClick = (e: React.MouseEvent) => {
    e.preventDefault();
    // On mobile screen or native Android/iOS app: directly navigate to dedicated Notifications page
    if (isNative || isMobileScreen) {
      setIsOpen(false);
      navigate('/notifications');
      return;
    }
    // On desktop: the panel on the right side
    setIsOpen(true);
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
    setIsOpen(false);
    const target = resolveNotificationTarget(item);
    if (target) {
      navigate(target.path, {
        state: { fromNotification: true, searchName: target.searchName },
      });
    }
  };

  return (
    <div className="relative font-sf-display">
      {/* Apple HIG Bell Trigger Button (SF Symbol bell.badge) */}
      <button
        type="button"
        onClick={handleBellClick}
        title={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
        className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-all focus:outline-none cursor-pointer ${
          isOpen
            ? 'bg-black/[0.08] text-[#1d1d1f]'
            : 'text-[#48484a] hover:text-[#1d1d1f] hover:bg-black/[0.05] active:bg-black/[0.08]'
        }`}
        aria-label="Notifications"
      >
        <AppleBellIcon size={18} strokeWidth={1.75} hasBadge={unreadCount > 0} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 bg-[#ff3b30] text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white shadow-2xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* On computers; phones have the Notifications page */}
      {isOpen && !isMobileScreen && !isNative && (
        <NotificationPanel
          notifications={notifications}
          onAllowAlerts={hasPermission ? undefined : handleRequestPermission}
          onOpen={handleNotificationClick}
          onRead={handleMarkAsRead}
          onDelete={handleDelete}
          onReadAll={handleMarkAllRead}
          onSeeAll={() => {
            setIsOpen(false);
            navigate('/notifications');
            window.scrollTo(0, 0);
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}

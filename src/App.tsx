import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { AuthProvider } from './context/AuthContext';
import { AlertProvider } from './context/AlertContext';
import ProtectedRoute from './components/common/ProtectedRoute';
import AppPageLoader from './components/common/AppPageLoader';
import Layout from './components/Layout';
import AdminRoute from './components/common/AdminRoute';
import pushNotificationService from './services/pushNotificationService';
import callTrackingService from './services/callTrackingService';
import PostCallOutcomeModal from './components/calls/PostCallOutcomeModal';
import ReminderAlertModal from './components/ReminderAlertModal';
import FestivalWish from './components/wish/FestivalWish';
import { useAuth } from './context/AuthContext';
import { isAdmin as checkIsAdmin, isMarketing } from './utils/rbac';
import { PLATFORMS } from './config/constants';
import { GOOGLE_BACK } from './services/api/integrationsService';
import { loadUserSettings, saveUserSetting, stopUserSettingsSync, userSettingsLoaded } from './services/userSettings';
import { applyServerAppearance, hasLocalAppearance, persistAppearance, resetAppearanceLocal } from './theme/appTheme';
import { hasLocalPrefs, importPrefs } from './components/board/boardEngine';
import { importLeadsView } from './components/leads/leadsView';
import { importOwnCallStatuses } from './services/ownCallStatuses';
import { importSheetWidths } from './components/leads/sheetColumns';
import { importCustomizeGuide } from './components/leads/CustomizeGuide';

// Pages load on demand so the app opens fast on slow phones
/**
 * After a new version is published, an open tab still asks for old page files that no longer exist.
 * Reload once (to pick up the new version) instead of showing an error.
 */
function lazyPage<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return React.lazy(() =>
    load().catch((err) => {
      const key = 'ssa_chunk_reload_at';
      const last = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - last > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    })
  );
}

const Login = lazyPage(() => import('./pages/Login'));
const Dashboard = lazyPage(() => import('./pages/Dashboard'));
const Leads = lazyPage(() => import('./pages/Leads'));
const Campaigns = lazyPage(() => import('./pages/Campaigns'));
const Board = lazyPage(() => import('./pages/Board'));
const LeadsSheet = lazyPage(() => import('./pages/LeadsSheet'));
const AdminLeads = lazyPage(() => import('./pages/AdminLeads'));
const WeeklyReport = lazyPage(() => import('./pages/WeeklyReport'));
const MetaTracking = lazyPage(() => import('./pages/MetaTracking'));
const ImportLeads = lazyPage(() => import('./pages/ImportLeads'));
const Customers = lazyPage(() => import('./pages/Customers'));
const Chat = lazyPage(() => import('./pages/Chat'));
const UserAdmin = lazyPage(() => import('./pages/UserAdmin'));
const CandidateDetail = lazyPage(() => import('./pages/CandidateDetail'));
const MarketingLeadDetail = lazyPage(() => import('./pages/MarketingLeadDetail'));
const CalendarPage = lazyPage(() => import('./pages/CalendarPage'));
const AttendancePage = lazyPage(() => import('./pages/AttendancePage'));
const AttendanceApprovePage = lazyPage(() => import('./pages/AttendanceApprovePage'));
const StaffProfile = lazyPage(() => import('./pages/StaffProfile'));
const ReportsPage = lazyPage(() => import('./pages/ReportsPage'));
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage'));
const Integrations = lazyPage(() => import('./pages/Integrations'));
const PrivacyPolicy = lazyPage(() => import('./pages/PrivacyPolicy'));
const DataDeletion = lazyPage(() => import('./pages/DataDeletion'));
const TermsOfService = lazyPage(() => import('./pages/TermsOfService'));

/** The Campaigns page is for the web only: the Android app has no menu for it, and an old link opens Home. */
function CampaignsRoute() {
  return Capacitor.isNativePlatform() ? <Navigate to="/" replace /> : <Campaigns />;
}

/** The marketing team opens only its own pages; any other address leads to its Leads page, and the end of the Google sign-in to the lead where it began. */
const MARKETING_PAGES = /^\/(|leads|admin-leads|board|campaigns|weekly-report|calendar|chat|profile|attendance\/verify)(\/|$)/;

function Home() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!isMarketing(user) || MARKETING_PAGES.test(pathname)) return <Layout />;
  return <Navigate to={(pathname === '/integrations' && sessionStorage.getItem(GOOGLE_BACK)) || '/admin-leads'} replace />;
}

/** The links to the leads on the home page: the marketing team comes to its own Leads page, which starts with the stage, program or platform that was pressed. */
function LeadsRoute() {
  const { user } = useAuth();
  const { search } = useLocation();
  if (!isMarketing(user)) return <Leads />;
  const asked = new URLSearchParams(search);
  const desk = asked.get('desk') || '';
  const platform = PLATFORMS[asked.get('source') || '']?.label.toLowerCase();
  const filters = {
    stage: asked.get('status') || 'ALL',
    program: ['WORK_VISA', 'STUDY_VISA'].includes(desk) ? desk : 'ALL',
    more: platform ? { platform } : {},
  };
  sessionStorage.setItem(`ssa_leads_search:${user?.login || ''}`, JSON.stringify({ filters }));
  return <Navigate to="/admin-leads" replace />;
}

/** One lead: the marketing team has its own page; everybody else works on the usual one. */
function LeadRoute() {
  const { user } = useAuth();
  return isMarketing(user) ? <MarketingLeadDetail /> : <CandidateDetail />;
}

/** The attendance roster is for admins; staff have their attendance on the Profile page. */
function AttendanceRoute() {
  const { user, loading } = useAuth();
  if (loading) return <AppPageLoader message="Loading..." />;
  return checkIsAdmin(user) ? <AttendancePage /> : <Navigate to="/profile" replace />;
}

/** Loads the signed-in user's saved settings (appearance, board layout) from their account. */
function UserSettingsSync() {
  const { user, isAuthenticated } = useAuth();
  const login = ((user as any)?.login || '').toLowerCase();

  React.useEffect(() => {
    if (!isAuthenticated || !login) {
      stopUserSettingsSync();
      return;
    }
    let cancelled = false;
    (async () => {
      const owner = localStorage.getItem('ssa_settings_owner');
      if (owner && owner !== login) resetAppearanceLocal();
      localStorage.setItem('ssa_settings_owner', login);

      const saved = await loadUserSettings();
      if (cancelled) return;

      if (saved.appearance) applyServerAppearance(saved.appearance);
      else if (hasLocalAppearance()) persistAppearance(); // first time: keep the look this device already had

      if (saved.leads_view) importLeadsView(login, saved.leads_view);
      if (userSettingsLoaded()) {
        importCustomizeGuide(login, saved.leads_customize_guide);
        importOwnCallStatuses(login, saved.call_statuses);
        importSheetWidths(login, saved.leads_sheet_widths);
      }

      if (saved.board_prefs) importPrefs(login, saved.board_prefs);
      else if (hasLocalPrefs(login)) {
        try {
          saveUserSetting('board_prefs', JSON.parse(localStorage.getItem(`ssa_board_prefs_v1:${login}`) || 'null'));
        } catch {
          /* ignore */
        }
      }
      window.dispatchEvent(new Event('ssa-settings-loaded'));
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, login]);

  return null;
}

function PushNotificationListener() {
  const navigate = useNavigate();

  React.useEffect(() => {
    // Initialize Capacitor Push Notifications & Call Tracking on mobile devices
    pushNotificationService.initialize();
    callTrackingService.initialize();

    const handleNavigate = (event: any) => {
      const path = event.detail?.path;
      const state = event.detail?.state;
      if (path) {
        // Not signed in yet: remember where the tap should go and open it right after login
        if (!localStorage.getItem('id_token')) {
          try { sessionStorage.setItem('ssa_pending_nav', path); } catch { /* ignore */ }
        }
        navigate(path, state ? { state } : undefined);
      }
    };

    window.addEventListener('ssa_navigate_to', handleNavigate);
    return () => {
      window.removeEventListener('ssa_navigate_to', handleNavigate);
    };
  }, [navigate]);

  return null;
}

function MobileKeyboardManager() {
  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const isTextInput = (el: EventTarget | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      if (tag === 'textarea' || tag === 'select') return true;
      if (tag === 'input') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'range', 'color', 'hidden'].includes(type);
      }
      return el.isContentEditable;
    };

    const isMobileViewport = () => window.innerWidth < 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const isNativePlatform = Capacitor.isNativePlatform();
    document.body.classList.toggle('native-app', isNativePlatform);

    let baseHeight = window.visualViewport?.height || window.innerHeight;
    let blurTimer: number | null = null;
    let scrollTimer: number | null = null;

    const setKeyboardOpen = (open: boolean) => {
      document.body.classList.toggle('keyboard-open', open);
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!isMobileViewport() || !isTextInput(e.target)) return;
      if (blurTimer) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      setKeyboardOpen(true);

      const targetEl = e.target;
      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        try {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
      }, 200);
    };

    const onFocusOut = () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (!isTextInput(document.activeElement)) {
          setKeyboardOpen(false);
        }
      }, 120);
    };

    const onViewportResize = () => {
      if (!isMobileViewport()) {
        setKeyboardOpen(false);
        return;
      }
      const currentHeight = window.visualViewport?.height || window.innerHeight;
      if (currentHeight > baseHeight) {
        baseHeight = currentHeight;
      }
      const inputFocused = isTextInput(document.activeElement);
      const keyboardVisible = inputFocused && baseHeight - currentHeight > 160;
      if (!inputFocused) {
        setKeyboardOpen(false);
      } else if (keyboardVisible) {
        setKeyboardOpen(true);
        const active = document.activeElement;
        if (active instanceof HTMLElement) {
          window.setTimeout(() => {
            try {
              active.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } catch {}
          }, 80);
        }
      }
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    window.visualViewport?.addEventListener('resize', onViewportResize);
    window.addEventListener('resize', onViewportResize);

    return () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
      window.removeEventListener('resize', onViewportResize);
      if (blurTimer) window.clearTimeout(blurTimer);
      if (scrollTimer) window.clearTimeout(scrollTimer);
      document.body.classList.remove('keyboard-open', 'native-app');
    };
  }, []);

  return null;
}

function ModalScrollLockManager() {
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const MODAL_SELECTOR = [
      '[role="dialog"]',
      '[aria-modal="true"]',
      '.ios-modal-backdrop',
      '.zoho-modal-backdrop',
      '.ov.show',
      '.ov.on',
      '.crm-t .app.open',
      'div.fixed.inset-0.z-50',
      'div.fixed.inset-0.z-\\[60\\]',
      'div.fixed.inset-0.z-\\[70\\]',
    ].join(', ');

    let isLocked = false;
    let isFixedBodyLock = false;
    let savedScrollY = 0;
    let touchStartY = 0;

    const isElementActuallyVisible = (el: HTMLElement): boolean => {
      if (el.getClientRects().length === 0) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      let cur: HTMLElement | null = el;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const st = window.getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') {
          return false;
        }
        cur = cur.parentElement;
      }
      return true;
    };

    const hasActiveModal = (): boolean => {
      const candidates = document.querySelectorAll<HTMLElement>(MODAL_SELECTOR);
      for (const el of candidates) {
        if (isElementActuallyVisible(el)) {
          return true;
        }
      }
      return false;
    };

    const shouldUseFixedBodyLock = () =>
      window.innerWidth < 768 ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    const findScrollableParent = (target: EventTarget | null): HTMLElement | null => {
      let cur = target instanceof HTMLElement ? target : null;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const st = window.getComputedStyle(cur);
        const canScrollY =
          (st.overflowY === 'auto' || st.overflowY === 'scroll') &&
          cur.scrollHeight > cur.clientHeight + 1;
        if (canScrollY) return cur;
        cur = cur.parentElement;
      }
      return null;
    };

    const lockScroll = () => {
      if (isLocked) return;
      isLocked = true;
      savedScrollY = window.scrollY || window.pageYOffset || 0;
      document.documentElement.classList.add('modal-open');
      document.body.classList.add('modal-open');
      // Only use position:fixed lock on mobile/touch viewports so desktop sticky sidebars never shift
      if (shouldUseFixedBodyLock()) {
        isFixedBodyLock = true;
        document.body.style.position = 'fixed';
        document.body.style.top = `-${savedScrollY}px`;
        document.body.style.left = '0';
        document.body.style.right = '0';
        document.body.style.width = '100%';
      }
    };

    const unlockScroll = () => {
      if (!isLocked) return;
      isLocked = false;
      const restoreY = isFixedBodyLock;
      isFixedBodyLock = false;
      document.documentElement.classList.remove('modal-open');
      document.body.classList.remove('modal-open');
      if (restoreY) {
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.left = '';
        document.body.style.right = '';
        document.body.style.width = '';
        window.scrollTo(0, savedScrollY);
      }
    };

    const syncLock = () => {
      if (hasActiveModal()) {
        lockScroll();
      } else {
        unlockScroll();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isLocked) return;
      // Allow multi-touch gestures if needed, only guard single-finger scroll dragging
      if (e.touches.length !== 1) return;

      const target = e.target;
      if (target instanceof HTMLInputElement && target.type === 'range') return;

      const scrollable = findScrollableParent(target);
      if (!scrollable) {
        // Dragging on dimmed backdrop or non-scrollable modal chrome -> block background scroll
        if (e.cancelable) e.preventDefault();
        return;
      }

      const currentY = e.touches[0].clientY;
      const deltaY = currentY - touchStartY;
      const atTop = scrollable.scrollTop <= 0;
      const atBottom =
        scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1;

      if ((atTop && deltaY > 0) || (atBottom && deltaY < 0)) {
        if (e.cancelable) e.preventDefault();
      }
    };

    // Check at most ~6 times a second; checking on every DOM change makes low-end phones lag
    let syncTimer: number | null = null;
    const scheduleSync = () => {
      if (syncTimer !== null) return;
      syncTimer = window.setTimeout(() => {
        syncTimer = null;
        syncLock();
      }, 160);
    };
    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    syncLock();

    return () => {
      observer.disconnect();
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      unlockScroll();
    };
  }, []);

  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <AlertProvider>
        <BrowserRouter>
          <PushNotificationListener />
          <UserSettingsSync />
          <MobileKeyboardManager />
          <ModalScrollLockManager />
          <PostCallOutcomeModal />
          <ReminderAlertModal />
          <FestivalWish />
          <React.Suspense fallback={<AppPageLoader message="Loading..." />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/data-deletion" element={<DataDeletion />} />
            <Route path="/data-deletion-instructions" element={<DataDeletion />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/terms-of-service" element={<TermsOfService />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Home />
                </ProtectedRoute>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="leads" element={<LeadsRoute />} />
              <Route path="board" element={<Board />} />
              <Route path="sheet" element={<LeadsSheet />} />
              <Route
                path="admin-leads"
                element={
                  <AdminRoute marketing>
                    <AdminLeads />
                  </AdminRoute>
                }
              />
              <Route
                path="weekly-report"
                element={
                  <AdminRoute marketing>
                    <WeeklyReport />
                  </AdminRoute>
                }
              />
              <Route
                path="meta-tracking"
                element={
                  <AdminRoute>
                    <MetaTracking />
                  </AdminRoute>
                }
              />
              <Route path="campaigns" element={<CampaignsRoute />} />
              <Route path="leads/:id" element={<LeadRoute />} />
              <Route path="candidates/:id" element={<CandidateDetail />} />
              <Route
                path="import"
                element={
                  <AdminRoute>
                    <ImportLeads />
                  </AdminRoute>
                }
              />
              <Route path="customers" element={<Customers />} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="attendance" element={<AttendanceRoute />} />
              <Route path="attendance/verify/:id" element={<AttendanceApprovePage />} />
              <Route path="profile" element={<StaffProfile />} />
              <Route path="chat" element={<Chat />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="integrations" element={<Integrations />} />
              <Route path="integrations/callback" element={<Integrations />} />
              <Route path="integrations/google/callback" element={<Integrations />} />
              <Route
                path="users"
                element={
                  <AdminRoute superOnly>
                    <UserAdmin />
                  </AdminRoute>
                }
              />
              <Route
                path="reports"
                element={
                  <AdminRoute>
                    <ReportsPage />
                  </AdminRoute>
                }
              />
              {/* Old links: both are now tabs of the user management page */}
              <Route path="notification-log" element={<Navigate to="/users?tab=notifications" replace />} />
              <Route path="biometrics" element={<Navigate to="/users?tab=biometrics" replace />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </React.Suspense>
        </BrowserRouter>
      </AlertProvider>
    </AuthProvider>
  );
}

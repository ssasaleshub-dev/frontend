import { toLocalDateString } from '../../utils/dateTimeUtils';
/**
 * Staff Attendance Service (MNC-Grade Enterprise Tracking)
 * Supports Daily Login / Logout punches, Work Modes (Office, Remote, Field),
 * Automatic Duration Tracking, Offline Resilience, and Admin Roster Management.
 */

import axiosClient from './axiosClient';

export interface StaffAttendanceRecord {
  id?: number | string;
  userId: string;
  userName: string;
  userRole?: string;
  attendanceDate: string; // YYYY-MM-DD
  checkInTime?: string;   // ISO string
  checkOutTime?: string;  // ISO string
  workMode: 'OFFICE' | 'REMOTE' | 'FIELD' | string;
  status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'OVERTIME' | 'ON_DUTY' | string;
  totalMinutes?: number;
  totalHoursFormatted?: string; // e.g. "8h 30m"
  checkInNote?: string;
  checkOutNote?: string;
  ipAddress?: string;
  deviceInfo?: string;
  createdAt?: string;
  updatedAt?: string;
  isCheckedIn?: boolean;
  isCheckedOut?: boolean;
  isWorkingNow?: boolean;
}

export interface AttendanceAdminSummary {
  date: string;
  totalPresent: number;
  currentlyWorking: number;
  completedCheckout: number;
  lateCount: number;
  halfDayCount: number;
  overtimeCount: number;
  averageHours: number;
}

const STORAGE_PREFIX = 'ssa_attendance_';
const inFlightTodayMap = new Map<string, Promise<StaffAttendanceRecord | null>>();
const todayCacheMap = new Map<string, { record: StaffAttendanceRecord | null; timestamp: number }>();

export const attendanceService = {
  /**
   * Invalidate cached today attendance record so the next read is 100% fresh from server.
   */
  invalidateTodayCache(userId?: string): void {
    if (userId) {
      todayCacheMap.delete(userId);
      inFlightTodayMap.delete(userId);
    } else {
      todayCacheMap.clear();
      inFlightTodayMap.clear();
    }
  },
  /**
   * Check in (Login punch)
   */
  async checkIn(params: {
    userId: string;
    userName?: string;
    userRole?: string;
    workMode?: 'OFFICE' | 'REMOTE' | 'FIELD';
    note?: string;
    deviceId?: string;
    biometricKeyId?: string;
    deviceInfo?: string;
  }): Promise<StaffAttendanceRecord> {
    const todayStr = toLocalDateString(new Date());
    const nowIso = new Date().toISOString();

    const defaultDeviceInfo = typeof navigator !== 'undefined'
      ? `${navigator.userAgent.includes('Mobile') ? 'Mobile' : 'Desktop'} - ${navigator.platform}`
      : 'Web Client';

    const resolvedDeviceInfo = params.deviceInfo || defaultDeviceInfo;

    const payload: Record<string, any> = {
      userId: params.userId,
      userName: params.userName || params.userId,
      userRole: params.userRole || 'STAFF',
      workMode: params.workMode || 'OFFICE',
      note: params.note || '',
      deviceInfo: resolvedDeviceInfo,
    };

    if (params.deviceId) {
      payload.deviceId = params.deviceId;
    }
    if (params.biometricKeyId) {
      payload.biometricKeyId = params.biometricKeyId;
    }

    // Optimistic record
    const optimisticRecord: StaffAttendanceRecord = {
      id: `att_${Date.now()}`,
      userId: params.userId,
      userName: params.userName || params.userId,
      userRole: params.userRole || 'STAFF',
      attendanceDate: todayStr,
      checkInTime: nowIso,
      workMode: params.workMode || 'OFFICE',
      status: 'PRESENT',
      totalMinutes: 0,
      totalHoursFormatted: 'In Progress',
      checkInNote: params.note,
      deviceInfo: resolvedDeviceInfo,
    };

    // Save locally
    todayCacheMap.delete(params.userId);
    this.saveLocalRecord(params.userId, optimisticRecord);
    this.broadcastUpdate();

    try {
      const res = await axiosClient.post<StaffAttendanceRecord>('/api/attendance/check-in', payload);
      if (res && res.id) {
        this.saveLocalRecord(params.userId, res);
        this.broadcastUpdate();
        return res;
      }
      return optimisticRecord;
    } catch (err: any) {
      const errorMsg = err?.response?.data?.detail || err?.response?.data?.message || err?.message || 'Check-in failed';
      console.warn('Backend attendance check-in rejected:', errorMsg);
      // Revert optimistic cache on failure
      todayCacheMap.delete(params.userId);
      this.broadcastUpdate();
      throw new Error(errorMsg);
    }
  },

  /**
   * Check out (Logout punch)
   */
  async checkOut(params: { userId: string; note?: string }): Promise<StaffAttendanceRecord> {
    const nowIso = new Date().toISOString();
    const existing = this.getLocalRecord(params.userId);

    let totalMinutes = 0;
    let totalFormatted = '8h 00m';

    if (existing?.checkInTime) {
      const diffMs = new Date(nowIso).getTime() - new Date(existing.checkInTime).getTime();
      totalMinutes = Math.max(0, Math.floor(diffMs / 60000));
      const hours = Math.floor(totalMinutes / 60);
      const rem = totalMinutes % 60;
      totalFormatted = `${hours}h ${rem}m`;
    }

    // Update optimistic local state for checkout
    if (existing) {
      existing.checkOutTime = nowIso;
      existing.totalMinutes = totalMinutes;
      existing.totalHoursFormatted = totalFormatted;
      existing.status = 'PRESENT';
      this.saveLocalRecord(params.userId, existing);
    }

    try {
      todayCacheMap.delete(params.userId);
      const res = await axiosClient.post<StaffAttendanceRecord>('/api/attendance/check-out', {
        userId: params.userId,
        note: params.note || '',
      });
      if (res && res.id) {
        this.saveLocalRecord(params.userId, res);
        this.broadcastUpdate();
        return res;
      }
      throw new Error('Check-out returned empty response');
    } catch (err: any) {
      const errorMsg = err?.response?.data?.detail || err?.response?.data?.message || err?.message || 'Check-out failed';
      console.warn('Backend attendance check-out rejected:', errorMsg);
      throw new Error(errorMsg);
    }
  },

  /**
   * Get today's attendance for user (deduplicated with 30s cache)
   */
  async getTodayAttendance(userId: string, force = false): Promise<StaffAttendanceRecord | null> {
    if (!userId) return null;

    const cached = todayCacheMap.get(userId);
    if (!force && cached && Date.now() - cached.timestamp < 30000) {
      return cached.record;
    }

    if (!force && inFlightTodayMap.has(userId)) {
      return inFlightTodayMap.get(userId)!;
    }

    const fetchPromise = (async () => {
      try {
        const res = await axiosClient.get<StaffAttendanceRecord>('/api/attendance/today', {
          params: { userId },
        });
        if (res && res.attendanceDate) {
          this.saveLocalRecord(userId, res);
          todayCacheMap.set(userId, { record: res, timestamp: Date.now() });
          return res;
        }
      } catch {
        // fallback
      } finally {
        inFlightTodayMap.delete(userId);
      }

      const local = this.getLocalRecord(userId);
      todayCacheMap.set(userId, { record: local, timestamp: Date.now() });
      return local;
    })();

    inFlightTodayMap.set(userId, fetchPromise);
    return fetchPromise;
  },

  /**
   * Get history for user
   */
  async getMyHistory(userId: string, fromDate?: string, toDate?: string): Promise<StaffAttendanceRecord[]> {
    if (!userId) return [];

    try {
      const res = await axiosClient.get<StaffAttendanceRecord[]>('/api/attendance/my-history', {
        params: { userId, fromDate, toDate },
      });
      if (Array.isArray(res)) {
        return res;
      }
    } catch {
      // fallback
    }

    const localToday = this.getLocalRecord(userId);
    return localToday ? [localToday] : [];
  },

  /**
   * Admin: Get all attendance records across staff
   */
  async getAllAttendanceAdmin(fromDate?: string, toDate?: string, userIdFilter?: string): Promise<StaffAttendanceRecord[]> {
    try {
      const res = await axiosClient.get<StaffAttendanceRecord[]>('/api/attendance/admin/all', {
        params: { fromDate, toDate, userIdFilter },
      });
      if (Array.isArray(res)) {
        return res;
      }
    } catch (err) {
      console.warn('Admin attendance roster fallback:', err);
    }
    return [];
  },

  /**
   * Admin: Get real-time summary statistics
   */
  async getAdminSummary(date?: string): Promise<AttendanceAdminSummary> {
    const fallbackDate = date || toLocalDateString(new Date());
    try {
      const res = await axiosClient.get<AttendanceAdminSummary>('/api/attendance/admin/summary', {
        params: { date: fallbackDate },
      });
      if (res && typeof res.totalPresent === 'number') {
        return res;
      }
    } catch {
      // fallback
    }

    return {
      date: fallbackDate,
      totalPresent: 0,
      currentlyWorking: 0,
      completedCheckout: 0,
      lateCount: 0,
      halfDayCount: 0,
      overtimeCount: 0,
      averageHours: 0,
    };
  },

  // Local storage helpers
  saveLocalRecord(userId: string, record: StaffAttendanceRecord): void {
    if (typeof window === 'undefined') return;
    try {
      const today = toLocalDateString(new Date());
      localStorage.setItem(`${STORAGE_PREFIX}${userId}_${today}`, JSON.stringify(record));
    } catch {
      // ignore
    }
  },

  getLocalRecord(userId: string): StaffAttendanceRecord | null {
    if (typeof window === 'undefined') return null;
    try {
      const today = toLocalDateString(new Date());
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}_${today}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  broadcastUpdate(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ssa_attendance_updated'));
    }
  },
};

export default attendanceService;


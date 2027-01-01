import axiosClient from './axiosClient';

export type EventType = 'REMINDER' | 'EVENT' | 'CALL' | 'INTERVIEW' | 'FOLLOWUP' | 'HOLIDAY' | 'TASK';
export type EventPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type NotificationType = 'REMINDER' | 'LEAD_ASSIGNED' | 'STATUS_CHANGE' | 'SYSTEM' | 'CALL' | string;

export interface CalendarEventDTO {
  id: string;
  userId: string;
  title: string;
  description?: string;
  eventDate: string; // YYYY-MM-DD
  eventTime?: string; // HH:mm
  eventType: EventType;
  priority: EventPriority;
  candidateId?: string | number;
  candidateName?: string;
  isCompleted: boolean;
  notificationSent: boolean;
  remindBeforeMinutes?: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDTO {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  referenceId?: string;
  referenceType?: 'EVENT' | 'LEAD' | string;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
  scheduledFor?: string;
  isServerBacked?: boolean;
}

/**
 * Enterprise Internal Notification & Reminder API Service (MNC Standard)
 * Full dynamic REST integration for SSA internal notification & reminder engine.
 */
export const notificationApiService = {
  // --- Calendar Events & Reminders ---
  getEvents: async (params?: { month?: number; year?: number; candidateId?: string | number }): Promise<CalendarEventDTO[]> => {
    return axiosClient.get('/api/events', { params });
  },

  /**
   * Reminders for one candidate. Filters client-side as well, so the result stays correct
   * even if the backend ignores the candidateId query parameter and returns every event.
   */
  getEventsForCandidate: async (candidateId: string | number): Promise<CalendarEventDTO[]> => {
    const events = await axiosClient.get<CalendarEventDTO[]>('/api/events', { params: { candidateId } });
    if (!Array.isArray(events)) return [];
    return events.filter((e) => e.candidateId != null && String(e.candidateId) === String(candidateId));
  },

  getEventById: async (id: string): Promise<CalendarEventDTO> => {
    return axiosClient.get(`/api/events/${id}`);
  },

  createEvent: async (eventData: Partial<CalendarEventDTO>): Promise<CalendarEventDTO> => {
    return axiosClient.post('/api/events', eventData);
  },

  updateEvent: async (id: string, updates: Partial<CalendarEventDTO>): Promise<CalendarEventDTO> => {
    return axiosClient.put(`/api/events/${id}`, updates);
  },

  toggleEventComplete: async (id: string): Promise<CalendarEventDTO> => {
    return axiosClient.patch(`/api/events/${id}/toggle-complete`);
  },

  /** Marks it as done; stays done when somebody else did it a moment ago. */
  completeEvent: async (id: string): Promise<CalendarEventDTO> => {
    return axiosClient.patch(`/api/events/${id}/toggle-complete?completed=true`);
  },

  deleteEvent: async (id: string): Promise<any> => {
    return axiosClient.delete(`/api/events/${id}`);
  },

  // --- Internal Notifications Inbox ---
  getNotifications: async (userId?: string): Promise<NotificationDTO[]> => {
    return axiosClient.get('/api/notifications', { params: { ...(userId ? { userId } : {}), limit: 200 } });
  },

  getUnreadCount: async (userId?: string): Promise<{ count: number }> => {
    return axiosClient.get('/api/notifications/unread-count', { params: userId ? { userId } : {} });
  },

  markAsRead: async (id: string): Promise<any> => {
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
      return { success: true };
    }
    return axiosClient.patch(`/api/notifications/${id}/read`).catch(() => ({ success: true }));
  },

  markAllAsRead: async (): Promise<any> => {
    return axiosClient.patch('/api/notifications/read-all').catch(() => ({ success: true }));
  },

  deleteNotification: async (id: string): Promise<any> => {
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
      return { success: true };
    }
    return axiosClient.delete(`/api/notifications/${id}`).catch(() => ({ success: true }));
  },

  clearAllNotifications: async (): Promise<any> => {
    return axiosClient.delete('/api/notifications').catch(() => ({ success: true }));
  },
};

export default notificationApiService;

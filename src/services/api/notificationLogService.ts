import axiosClient from './axiosClient';

export type LogChannel = 'PUSH' | 'EMAIL' | 'IN_APP';
export type LogStatus = 'SENT' | 'FAILED' | 'NO_DEVICE';

export interface NotificationLogEntry {
  id: number;
  createdAt: string;
  channel: LogChannel;
  type?: string;
  recipient?: string;
  title?: string;
  message?: string;
  status: LogStatus;
  detail?: string;
  referenceType?: string;
  referenceId?: string;
  /** A push is one entry however many devices it went to. */
  devices?: number;
  delivered?: number;
}

export interface NotificationLogPage {
  items: NotificationLogEntry[];
  total: number;
  summary: { total: number; push: number; email: number; inApp: number; notDelivered: number };
}

export interface NotificationLogQuery {
  from?: string;
  to?: string;
  channel?: string;
  status?: string;
  search?: string;
  page?: number;
  size?: number;
}

export type ReminderStatus = 'WAITING' | 'SENT' | 'DONE';

export interface ScheduledReminder {
  id: string;
  userId?: string;
  title?: string;
  description?: string;
  eventDate?: string;
  eventTime?: string;
  remindBeforeMinutes?: number;
  eventType?: string;
  priority?: string;
  candidateId?: number;
  candidateName?: string;
  meetingLink?: string;
  status: ReminderStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReminderPage {
  items: ScheduledReminder[];
  total: number;
}

export const notificationLogService = {
  async reminders(query: NotificationLogQuery): Promise<ReminderPage> {
    const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '' && value !== undefined));
    const data = await axiosClient.get<ReminderPage>('/api/notification-log/reminders', { params });
    if (!data || !Array.isArray(data.items)) throw new Error('The server does not have this list yet.');
    return data;
  },

  async search(query: NotificationLogQuery): Promise<NotificationLogPage> {
    const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '' && value !== undefined));
    // The shared client hands back the response body itself
    const data = await axiosClient.get<NotificationLogPage>('/api/notification-log', { params });
    // An older server answers unknown addresses with something else entirely
    if (!data || !Array.isArray(data.items)) throw new Error('The server does not have the notification log yet.');
    return data;
  },
};

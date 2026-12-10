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

export const notificationLogService = {
  async search(query: NotificationLogQuery): Promise<NotificationLogPage> {
    const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== '' && value !== undefined));
    // The shared client hands back the response body itself
    const data = await axiosClient.get<NotificationLogPage>('/api/notification-log', { params });
    // An older server answers unknown addresses with something else entirely
    if (!data || !Array.isArray(data.items)) throw new Error('The server does not have the notification log yet.');
    return data;
  },
};

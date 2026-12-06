import axiosClient from './axiosClient';

export type CallDirection = 'OUTGOING' | 'INCOMING' | 'MISSED';
export type CallStatus =
  | 'CONNECTED'
  | 'NOT_ANSWERED'
  | 'BUSY'
  | 'SWITCHED_OFF'
  | 'VOICEMAIL'
  | 'MISSED'
  | string;

export interface CallLogDTO {
  id: number | string;
  leadId?: number | string | null;
  leadToken?: string | null;
  leadName?: string | null;
  phoneNumber: string;
  direction: CallDirection;
  status?: CallStatus | null;
  durationSeconds: number;
  startedAt?: string | null;
  endedAt?: string | null;
  notes?: string | null;
  deviceCallId?: string | null;
  recordingUrl?: string | null;
  agentName?: string | null;
  agentLogin?: string | null;
  createdAt?: string | null;
}

export interface SyncCallLogPayload {
  leadId?: string;
  phoneNumber: string;
  direction: CallDirection;
  status?: CallStatus;
  durationSeconds: number;
  startedAt?: string;
  endedAt?: string;
  notes?: string;
  deviceCallId?: string;
}

export interface UpdateCallLogPayload {
  status?: CallStatus;
  notes?: string;
}

export function formatCallDuration(totalSeconds?: number | null): string {
  const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (secs < 60) return `${secs}s`;
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  const remPad = String(rem).padStart(2, '0');
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${remPad}s`;
  }
  return `${mins}m ${remPad}s`;
}

const DIRECTION_LABELS: Record<string, string> = {
  OUTGOING: 'Outgoing call',
  INCOMING: 'Incoming call',
  MISSED: 'Missed call',
};

const STATUS_LABELS: Record<string, string> = {
  CONNECTED: 'Connected',
  NOT_ANSWERED: 'No answer',
  BUSY: 'Busy',
  SWITCHED_OFF: 'Switched off',
  VOICEMAIL: 'Voicemail',
  MISSED: 'Missed',
  LOGGED: 'Logged',
};

export function formatCallDirectionLabel(direction?: CallDirection | string | null): string {
  const key = String(direction || 'OUTGOING').toUpperCase();
  return DIRECTION_LABELS[key] || 'Call';
}

export function formatCallStatusLabel(status?: CallStatus | null): string {
  if (!status) return '';
  const key = String(status).toUpperCase();
  return STATUS_LABELS[key] || key.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * For OUTGOING calls:
 * - duration > 0: only CONNECTED is selectable; all other statuses are disabled.
 * - duration === 0: CONNECTED is disabled; all other statuses are selectable.
 */
export function isCallStatusOptionDisabled(
  direction: CallDirection | string | undefined | null,
  durationSeconds: number | undefined | null,
  optionStatus: CallStatus
): boolean {
  if (direction !== 'OUTGOING') return false;
  const duration = Number(durationSeconds) || 0;
  return duration > 0 ? optionStatus !== 'CONNECTED' : optionStatus === 'CONNECTED';
}

function extractCallLogArray(res: unknown): CallLogDTO[] {
  if (Array.isArray(res)) return res;
  if (res && Array.isArray((res as { content?: CallLogDTO[] }).content)) {
    return (res as { content: CallLogDTO[] }).content;
  }
  return [];
}

function isNotFoundError(err: any): boolean {
  return (
    err?.response?.status === 404 ||
    String(err?.message || '').includes('404') ||
    String(err?.message || '').includes('No static resource')
  );
}

export const callLogsService = {
  syncCallLog: (payload: SyncCallLogPayload): Promise<CallLogDTO> =>
    axiosClient.post('/api/call-logs/sync', payload),

  uploadRecording: (
    callLogId: string | number,
    file: File | Blob,
    fileName?: string
  ): Promise<CallLogDTO> => {
    const formData = new FormData();
    if (fileName) {
      formData.append('file', file, fileName);
    } else {
      formData.append('file', file);
    }
    return axiosClient.post(`/api/call-logs/${callLogId}/recording`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  deleteRecording: async (callLogId: string | number): Promise<CallLogDTO | void> => {
    try {
      return await axiosClient.delete<CallLogDTO | void>(
        `/api/call-logs/${callLogId}/recording`
      );
    } catch (err: any) {
      const status = err?.status ?? err?.response?.status;
      if (status === 404 || status === 405) {
        const patched = await axiosClient.patch<CallLogDTO>(`/api/call-logs/${callLogId}`, {
          recordingUrl: null,
        });
        if (patched && patched.recordingUrl) {
          throw new Error(
            'Unable to delete call recording: server endpoint /api/call-logs/{id}/recording is not available.'
          );
        }
        return patched;
      }
      throw err;
    }
  },

  updateCallLog: (
    callLogId: string | number,
    payload: UpdateCallLogPayload
  ): Promise<CallLogDTO> =>
    axiosClient.patch(`/api/call-logs/${callLogId}`, payload),

  getLeadCallLogs: async (leadIdOrToken: string | number): Promise<CallLogDTO[]> => {
    // 1. Primary endpoint: /api/leads/{id}/call-logs
    try {
      const res = await axiosClient.get<CallLogDTO[] | { content?: CallLogDTO[] }>(
        `/api/leads/${leadIdOrToken}/call-logs`
      );
      return extractCallLogArray(res);
    } catch (err: any) {
      if (isNotFoundError(err)) {
        // Fallback: Query /api/call-logs?leadId=...
        try {
          const res = await axiosClient.get<CallLogDTO[] | { content?: CallLogDTO[] }>(
            '/api/call-logs',
            { params: { leadId: leadIdOrToken } }
          );
          return extractCallLogArray(res);
        } catch {
          return [];
        }
      }
      return [];
    }
  },

  getMyCallLogs: async (): Promise<CallLogDTO[]> => {
    try {
      const res = await axiosClient.get<CallLogDTO[] | { content?: CallLogDTO[] }>(
        '/api/call-logs/my'
      );
      return extractCallLogArray(res);
    } catch (err: any) {
      if (isNotFoundError(err)) {
        // Fallback to /api/call-logs if /my route isn't deployed yet
        try {
          const res = await axiosClient.get<CallLogDTO[] | { content?: CallLogDTO[] }>(
            '/api/call-logs',
            { params: { limit: 50, offset: 0 } }
          );
          return extractCallLogArray(res);
        } catch {
          return [];
        }
      }
      return [];
    }
  },

  getAllCallLogs: async (limit = 50, offset = 0): Promise<CallLogDTO[]> => {
    try {
      const res = await axiosClient.get<CallLogDTO[] | { content?: CallLogDTO[] }>(
        '/api/call-logs',
        { params: { limit, offset } }
      );
      return extractCallLogArray(res);
    } catch {
      return [];
    }
  },
};

export default callLogsService;

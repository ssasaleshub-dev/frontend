import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import callLogsService, {
  clientCallStatus,
  type CallDirection,
  type CallLogDTO,
  type CallStatus,
  type SyncCallLogPayload,
} from './api/callLogsService';
import authService from './api/authService';
import { API_BASE_URL } from '../config/constants';
import { isMarketingToken } from '../utils/rbac';

export interface CallTrackingSettings {
  folderUri: string | null;
  folderName: string | null;
  hasPhonePermission: boolean;
  hasAudioPermission: boolean;
  hasCallLogPermission: boolean;
  /** The call log still has to be allowed; never in an app version without it. */
  needsCallLog?: boolean;
  listenerStarted: boolean;
  /** The phone lets the call status popup open over other screens. */
  canShowPopup?: boolean;
}

export interface DetectedCallPayload {
  deviceCallId: string;
  leadId?: string;
  leadName?: string;
  phoneNumber: string;
  direction: CallDirection;
  durationSeconds: number;
  startedAtMs: number;
  endedAtMs: number;
  startedAt: string;
  endedAt: string;
}

export interface RecordingMatchResult {
  found: boolean;
  source?: 'AUTO_MEDIASTORE' | 'MANUAL_FOLDER';
  reason?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  lastModified?: number;
  uri?: string;
  /** Over the 50 MB that the server takes. */
  tooBig?: boolean;
}

type PhoneRecording = RecordingMatchResult & { durationSeconds: number };

export interface PostCallModalEventDetail {
  callLog?: CallLogDTO | null;
  detected: DetectedCallPayload;
  recordingState: 'CHECKING' | 'UPLOADED' | 'NOT_FOUND' | 'NO_FOLDER' | 'QUEUED_OFFLINE' | 'FAILED';
  recordingFileName?: string;
  /** Only when the recording was too big to upload. */
  recordingError?: string;
  queuedOffline?: boolean;
}

interface CallTrackingNativePlugin {
  getSettings(): Promise<CallTrackingSettings>;
  requestCallPermissions(): Promise<{
    hasPhonePermission: boolean;
    hasAudioPermission: boolean;
    hasCallLogPermission: boolean;
    needsCallLog?: boolean;
  }>;
  pickRecordingFolder(): Promise<{ cancelled?: boolean; folderUri?: string; folderName?: string }>;
  clearRecordingFolder(): Promise<{ cleared: boolean }>;
  setActiveLeadContext(opts: { leadId?: string; phoneNumber: string }): Promise<{ ok: boolean }>;
  clearActiveLeadContext(): Promise<{ ok: boolean }>;
  startPhoneStateListener(): Promise<{ started: boolean; reason?: string }>;
  getPendingCallEnded(): Promise<DetectedCallPayload & { hasPending: boolean }>;
  acknowledgeCallEnded(): Promise<{ ok: boolean }>;
  checkRecentCallLog(): Promise<DetectedCallPayload & { found: boolean }>;
  getRecentCalls(): Promise<{ calls: DetectedCallPayload[] }>;
  setSession(opts: { token?: string; baseUrl?: string }): Promise<void>;
  takeCall(opts: { deviceCallId: string }): Promise<{ ok: boolean }>;
  openPopupSettings(): Promise<void>;
  findMatchingRecording(opts: {
    phoneNumber: string;
    startedAtMs: number;
    endedAtMs: number;
  }): Promise<RecordingMatchResult>;
  findRecordingsOfNumber(opts: { phoneNumber: string; sinceMs: number }): Promise<{ recordings: PhoneRecording[] }>;
  uploadRecording(opts: {
    url: string;
    token: string;
    uri: string;
    fileName: string;
    mimeType: string;
  }): Promise<{ status: number; body: string }>;
  addListener(
    eventName: 'callEnded',
    listenerFunc: (data: DetectedCallPayload) => void
  ): Promise<PluginListenerHandle>;
}

const CallTrackingPlugin = registerPlugin<CallTrackingNativePlugin>('CallTrackingPlugin');

const OFFLINE_CALL_SYNC_KEY = 'ssa_offline_call_sync_queue_v1';
const OFFLINE_RECORDING_QUEUE_KEY = 'ssa_offline_recording_queue_v1';
const PROCESSED_DEVICE_CALLS_KEY = 'ssa_processed_device_calls_v1';
const ACTIVE_WEB_CALL_CTX_KEY = 'ssa_active_call_ctx_v1';
const KNOWN_RECORDINGS_KEY = 'ssa_known_recordings_v1';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Opening a lead looks this far back for its recordings, and not again for a while. */
const MISSED_RECORDINGS_MS = 30 * DAY_MS;
const LOOK_AGAIN_MS = 10 * 60 * 1000;
/** Newer recordings are left to the upload after the call. */
const JUST_RECORDED_MS = 10 * 60 * 1000;

const lastDigits = (phone: string): string => phone.replace(/\D/g, '').slice(-10);

interface QueuedCallSyncItem {
  payload: SyncCallLogPayload;
  startedAtMs: number;
  endedAtMs: number;
  queuedAt: number;
}

interface QueuedRecordingItem {
  callLogId: string | number;
  deviceCallId: string;
  phoneNumber: string;
  startedAtMs: number;
  endedAtMs: number;
  queuedAt: number;
  /** Not tried again before this time. */
  notBefore?: number;
}

/** After the server refused a recording for its size, the same file is not sent again for this long. */
const REFUSED_WAIT_MS = 30 * 60 * 1000;
const KEEP_QUEUED_MS = 7 * DAY_MS;

type UploadResult =
  | { state: 'UPLOADED'; callLog: CallLogDTO }
  | { state: 'OFFLINE' | 'FAILED' }
  | { state: 'TOO_BIG'; message: string; tryLater: boolean };

const sizeText = (bytes = 0): string => `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`;

/** The phone sends the file itself, piece by piece; a long recording does not fit in the memory of the web view. */
const sendRecording = (path: string, match: RecordingMatchResult, fileName: string) =>
  CallTrackingPlugin.uploadRecording({
    url: `${API_BASE_URL.replace(/\/+$/, '')}${path}`,
    token: authService.getToken() || '',
    uri: match.uri || '',
    fileName,
    mimeType: match.mimeType || 'audio/mp4',
  });

async function uploadRecording(callLogId: string | number, match: RecordingMatchResult, fileName: string): Promise<UploadResult> {
  if (match.tooBig) {
    return { state: 'TOO_BIG', tryLater: false, message: `Recording not uploaded: it is ${sizeText(match.sizeBytes)} and the limit is 50 MB.` };
  }
  const { status, body } = await sendRecording(`/api/call-logs/${callLogId}/recording`, match, fileName);
  if (status >= 200 && status < 300) return { state: 'UPLOADED', callLog: JSON.parse(body) };
  if (status === 413) {
    return {
      state: 'TOO_BIG',
      tryLater: true,
      message: `Recording not uploaded: it is ${sizeText(match.sizeBytes)}, over the size the server allows. Ask the admin to raise the server's upload limit to 50 MB; the app then tries again by itself.`,
    };
  }
  return { state: status === 0 || status >= 500 ? 'OFFLINE' : 'FAILED' };
}

class CallTrackingService {
  private initialized = false;
  private processingQueue = false;
  private activeSessionLeadName: Map<string, string> = new Map();
  private inFlightDeviceCalls: Set<string> = new Set();
  /** Recordings are read and uploaded one after the other; many at once can fill the phone's memory. */
  private recordingWork: Promise<void> = Promise.resolve();
  /** When each lead was last looked up for recordings that are still only on this phone. */
  private lookedForRecordings: Map<string, number> = new Map();

  public isAndroidNative(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  }

  public async getSettings(): Promise<CallTrackingSettings> {
    if (!this.isAndroidNative()) {
      return {
        folderUri: null,
        folderName: null,
        hasPhonePermission: false,
        hasAudioPermission: false,
        hasCallLogPermission: false,
        listenerStarted: false,
      };
    }
    try {
      return await CallTrackingPlugin.getSettings();
    } catch {
      return {
        folderUri: null,
        folderName: null,
        hasPhonePermission: false,
        hasAudioPermission: false,
        hasCallLogPermission: false,
        listenerStarted: false,
      };
    }
  }

  public async requestPermissions(): Promise<{
    hasPhonePermission: boolean;
    hasAudioPermission: boolean;
    hasCallLogPermission: boolean;
    needsCallLog?: boolean;
  }> {
    if (!this.isAndroidNative()) {
      return { hasPhonePermission: false, hasAudioPermission: false, hasCallLogPermission: false };
    }
    return CallTrackingPlugin.requestCallPermissions();
  }

  /** The popup after a call also works while the app is closed, so the phone keeps the sign-in until sign-out. */
  public syncSession(): void {
    if (!this.isAndroidNative()) return;
    const token = authService.getToken();
    CallTrackingPlugin.setSession(token ? { token, baseUrl: API_BASE_URL } : {}).catch(() => {});
  }

  public async openPopupSettings(): Promise<void> {
    if (this.isAndroidNative()) await CallTrackingPlugin.openPopupSettings();
  }

  public async pickRecordingFolder(): Promise<{ cancelled?: boolean; folderUri?: string; folderName?: string }> {
    if (!this.isAndroidNative()) {
      return { cancelled: true };
    }
    return CallTrackingPlugin.pickRecordingFolder();
  }

  public async clearRecordingFolder(): Promise<void> {
    if (!this.isAndroidNative()) return;
    await CallTrackingPlugin.clearRecordingFolder();
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    window.addEventListener('online', () => {
      this.processOfflineQueues().catch(() => {});
      this.checkPendingOrRecentCall().catch(() => {});
    });

    if (!this.isAndroidNative()) {
      return;
    }

    document.addEventListener(
      'click',
      (e) => {
        const anchor = (e.target as HTMLElement | null)?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
        if (!anchor) return;
        const href = anchor.getAttribute('href') || '';
        const phone = href.replace(/^tel:/i, '').trim();
        if (phone && !isMarketingToken(localStorage.getItem('id_token'))) {
          CallTrackingPlugin.setActiveLeadContext({ phoneNumber: phone }).catch(() => {});
        }
      },
      true
    );

    try {
      await CallTrackingPlugin.startPhoneStateListener();

      await CallTrackingPlugin.addListener('callEnded', (data) => {
        this.handleNativeCallEnded(data).catch(() => {});
      });

      await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          this.checkPendingOrRecentCall().catch(() => {});
          this.processOfflineQueues().catch(() => {});
        }
      });

      // Check on initial launch if a call completed while the app was closed
      setTimeout(() => {
        this.checkPendingOrRecentCall().catch(() => {});
        this.processOfflineQueues().catch(() => {});
      }, 1500);
    } catch (err) {
      console.warn('[CallTracking] Init warning:', err);
    }
  }

  /**
   * Call this whenever the staff taps a Call / tel: button on a Lead.
   */
  public async startTrackedCall(
    phoneNumber: string,
    leadId?: string | number | null,
    leadName?: string | null
  ): Promise<void> {
    const cleanPhone = (phoneNumber || '').trim();
    if (!cleanPhone) return;

    const strLeadId = leadId != null ? String(leadId) : undefined;
    if (strLeadId && leadName) {
      this.activeSessionLeadName.set(strLeadId, leadName);
    }

    try {
      localStorage.setItem(
        ACTIVE_WEB_CALL_CTX_KEY,
        JSON.stringify({
          leadId: strLeadId,
          leadName: leadName || undefined,
          phoneNumber: cleanPhone,
          startedAtMs: Date.now(),
        })
      );
    } catch {}

    if (this.isAndroidNative()) {
      try {
        await CallTrackingPlugin.setActiveLeadContext({
          leadId: strLeadId,
          phoneNumber: cleanPhone,
        });
        const settings = await CallTrackingPlugin.getSettings();
        if (settings.hasPhonePermission && !settings.listenerStarted) {
          await CallTrackingPlugin.startPhoneStateListener();
        }
      } catch {}
    }

    window.location.href = `tel:${cleanPhone}`;
  }

  private async checkPendingOrRecentCall(): Promise<void> {
    if (!this.isAndroidNative()) return;
    try {
      // With the call log allowed, incoming calls and calls made while the app was closed are here too
      if ((await CallTrackingPlugin.getSettings()).hasCallLogPermission) {
        const { calls } = await CallTrackingPlugin.getRecentCalls();
        for (const one of calls) await this.handleNativeCallEnded(one);
        return;
      }

      const pending = await CallTrackingPlugin.getPendingCallEnded();
      if (pending && pending.hasPending && pending.deviceCallId) {
        await CallTrackingPlugin.acknowledgeCallEnded().catch(() => {});
        await this.handleNativeCallEnded(pending);
        return;
      }

      const recent = await CallTrackingPlugin.checkRecentCallLog();
      if (recent && recent.found && recent.deviceCallId) {
        await this.handleNativeCallEnded(recent);
      }
    } catch {}
  }

  private getProcessedCallIds(): string[] {
    try {
      const raw = localStorage.getItem(PROCESSED_DEVICE_CALLS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private markCallProcessed(deviceCallId: string): void {
    try {
      const list = this.getProcessedCallIds().filter((id) => id !== deviceCallId);
      list.unshift(deviceCallId);
      localStorage.setItem(PROCESSED_DEVICE_CALLS_KEY, JSON.stringify(list.slice(0, 120)));
    } catch {}
  }

  private isCallProcessed(deviceCallId: string): boolean {
    return this.getProcessedCallIds().includes(deviceCallId);
  }

  private deriveDefaultStatus(direction: CallDirection, durationSeconds: number): CallStatus {
    return clientCallStatus(direction) ?? (durationSeconds > 0 ? 'CONNECTED' : 'NOT_ANSWERED');
  }

  private getStoredLeadName(leadId?: string): string | undefined {
    if (leadId && this.activeSessionLeadName.has(leadId)) {
      return this.activeSessionLeadName.get(leadId);
    }
    try {
      const raw = localStorage.getItem(ACTIVE_WEB_CALL_CTX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!leadId || String(parsed.leadId) === String(leadId)) {
          return parsed.leadName;
        }
      }
    } catch {}
    return undefined;
  }

  public async handleNativeCallEnded(raw: DetectedCallPayload): Promise<void> {
    if (!raw || !raw.deviceCallId) return;
    if (isMarketingToken(localStorage.getItem('id_token'))) return; // the marketing team only looks at leads
    if (this.inFlightDeviceCalls.has(raw.deviceCallId) || this.isCallProcessed(raw.deviceCallId)) {
      return;
    }

    const cleanPhone = (raw.phoneNumber || '').trim();
    if (!cleanPhone) {
      // Cannot sync a call log without a valid phone number
      this.markCallProcessed(raw.deviceCallId);
      return;
    }

    // Ensure user is authenticated before syncing
    const hasToken =
      localStorage.getItem('ssa_token') ||
      localStorage.getItem('id_token') ||
      localStorage.getItem('token');
    if (!hasToken) return;

    this.inFlightDeviceCalls.add(raw.deviceCallId);
    try {
      // A call found in the phone's call log may be a private one: keep it only when the number is a lead's
      if (!raw.leadId && raw.deviceCallId.startsWith('android-call-')) {
        try {
          const found = await callLogsService.matchPhone(cleanPhone);
          if (!found.matched) {
            this.markCallProcessed(raw.deviceCallId);
            return;
          }
          raw = { ...raw, leadId: found.leadId, leadName: found.leadName };
        } catch {
          return; // Server not reachable: asked again when the internet is back or the app is opened
        }
      }

      // Not asked here when the popup outside the app already asked; the recording is still attached
      const askHere = await CallTrackingPlugin.takeCall({ deviceCallId: raw.deviceCallId }).then((r) => r.ok, () => true);

      const detected: DetectedCallPayload = {
        ...raw,
        phoneNumber: cleanPhone,
        leadName: raw.leadName || this.getStoredLeadName(raw.leadId),
      };

      const defaultStatus = this.deriveDefaultStatus(detected.direction, detected.durationSeconds);
      const syncPayload: SyncCallLogPayload = {
        leadId: detected.leadId,
        phoneNumber: detected.phoneNumber,
        direction: detected.direction,
        status: defaultStatus,
        durationSeconds: Math.max(0, Math.round(detected.durationSeconds || 0)),
        startedAt: detected.startedAt,
        endedAt: detected.endedAt,
        deviceCallId: detected.deviceCallId,
      };

      let syncedCallLog: CallLogDTO | null = null;
      let queuedOffline = false;

      try {
        syncedCallLog = await callLogsService.syncCallLog(syncPayload);
        this.markCallProcessed(detected.deviceCallId);
      } catch (err: any) {
        if (!navigator.onLine || err?.isServerDown || !err?.response) {
          this.enqueueOfflineCallSync({
            payload: syncPayload,
            startedAtMs: detected.startedAtMs,
            endedAtMs: detected.endedAtMs,
            queuedAt: Date.now(),
          });
          this.markCallProcessed(detected.deviceCallId);
          queuedOffline = true;
        } else {
          // Non-network validation error; still avoid infinite retry spam
          this.markCallProcessed(detected.deviceCallId);
        }
      }

      if (syncedCallLog && !detected.leadId && syncedCallLog.leadId != null) {
        detected.leadId = String(syncedCallLog.leadId);
      }
      if (syncedCallLog?.leadName) {
        detected.leadName = syncedCallLog.leadName;
      }

      // Open the Post-Call Outcome Modal immediately with CHECKING / QUEUED status
      const settings = await this.getSettings();
      const canScanRecording = settings.hasAudioPermission || Boolean(settings.folderUri);
      const initialRecordingState: PostCallModalEventDetail['recordingState'] = !canScanRecording
        ? 'NO_FOLDER'
        : queuedOffline
        ? 'QUEUED_OFFLINE'
        : 'CHECKING';

      if (askHere) {
        this.dispatchPostCallModal({
          callLog: syncedCallLog,
          detected,
          recordingState: initialRecordingState,
          queuedOffline,
        });
      }

      window.dispatchEvent(new CustomEvent('ssa-call-logs-updated', { detail: { leadId: detected.leadId } }));

      // Scan & upload recording (tries automatic MediaStore first, then manual SAF folder fallback)
      if (canScanRecording && syncedCallLog?.id && !queuedOffline) {
        this.scanAndUploadRecording(syncedCallLog.id, detected).catch(() => {});
      }
    } finally {
      this.inFlightDeviceCalls.delete(raw.deviceCallId);
      await CallTrackingPlugin.acknowledgeCallEnded().catch(() => {});
    }
  }

  public scanAndUploadRecording(callLogId: string | number, detected: DetectedCallPayload): Promise<void> {
    this.recordingWork = this.recordingWork.then(() => this.attachRecording(callLogId, detected)).catch(() => {});
    return this.recordingWork;
  }

  private async attachRecording(callLogId: string | number, detected: DetectedCallPayload): Promise<void> {
    if (!this.isAndroidNative()) return;

    // Nobody talked, so there is no recording; a search by time could find the one of another, private call
    if (!detected.durationSeconds) {
      this.dispatchRecordingStatus(detected.deviceCallId, 'NOT_FOUND');
      return;
    }

    try {
      // Give the system recorder a moment to finalize file flush if call just ended
      if (Date.now() - detected.endedAtMs < 2500) {
        await new Promise((r) => setTimeout(r, 2000));
      }

      let match = await CallTrackingPlugin.findMatchingRecording({
        phoneNumber: detected.phoneNumber,
        startedAtMs: detected.startedAtMs,
        endedAtMs: detected.endedAtMs,
      });

      // Retry once if call ended within the last 10s and MediaStore/SAF hadn't finished indexing yet
      if (!match.found && Date.now() - detected.endedAtMs < 10000) {
        await new Promise((r) => setTimeout(r, 3000));
        match = await CallTrackingPlugin.findMatchingRecording({
          phoneNumber: detected.phoneNumber,
          startedAtMs: detected.startedAtMs,
          endedAtMs: detected.endedAtMs,
        });
      }

      if (!match.found) {
        this.dispatchRecordingStatus(detected.deviceCallId, 'NOT_FOUND');
        return;
      }

      const fileName = match.fileName || `recording_${detected.endedAtMs}.m4a`;
      const result = await uploadRecording(callLogId, match, fileName);

      if (result.state === 'UPLOADED') {
        const updated = result.callLog;
        this.dispatchRecordingStatus(detected.deviceCallId, 'UPLOADED', fileName, updated);
        window.dispatchEvent(new CustomEvent('ssa-call-logs-updated', { detail: { leadId: updated.leadId || detected.leadId } }));
        return;
      }
      const refused = result.state === 'TOO_BIG';
      if (result.state === 'OFFLINE' || (refused && result.tryLater)) {
        this.enqueueOfflineRecording({
          callLogId,
          deviceCallId: detected.deviceCallId,
          phoneNumber: detected.phoneNumber,
          startedAtMs: detected.startedAtMs,
          endedAtMs: detected.endedAtMs,
          queuedAt: Date.now(),
          notBefore: refused ? Date.now() + REFUSED_WAIT_MS : undefined,
        });
      }
      this.dispatchRecordingStatus(
        detected.deviceCallId,
        result.state === 'OFFLINE' ? 'QUEUED_OFFLINE' : 'FAILED',
        fileName,
        undefined,
        refused ? result.message : undefined
      );
    } catch {
      this.dispatchRecordingStatus(detected.deviceCallId, 'FAILED');
    }
  }

  /**
   * When a lead is opened: sends the recordings of its number that are on this phone and not in the app yet. The server
   * also leaves out the ones it already has.
   */
  public async uploadMissedRecordings(leadId: string | number, phoneNumber: string): Promise<void> {
    const key = String(leadId);
    if (!this.isAndroidNative() || !navigator.onLine || !authService.getToken() || isMarketingToken(localStorage.getItem('id_token'))) return;
    if (lastDigits(phoneNumber).length < 8 || Date.now() - (this.lookedForRecordings.get(key) || 0) < LOOK_AGAIN_MS) return;
    // A call of this number that still waits to be saved takes its recording with it
    const waiting = [...this.getOfflineCallQueue().map((q) => q.payload), ...this.getOfflineRecordingQueue()];
    if (waiting.some((w) => lastDigits(w.phoneNumber) === lastDigits(phoneNumber))) return;
    this.lookedForRecordings.set(key, Date.now());

    try {
      const settings = await this.getSettings();
      if (!settings.hasAudioPermission && !settings.folderUri) return;
      const { recordings } = await CallTrackingPlugin.findRecordingsOfNumber({ phoneNumber, sinceMs: Date.now() - MISSED_RECORDINGS_MS });
      const known = this.getKnownRecordings();
      const missing = recordings.filter(
        (r) => !r.tooBig && Date.now() - (r.lastModified || 0) > JUST_RECORDED_MS && !known.includes(this.recordingKey(r))
      );
      if (missing.length === 0) return;

      const saved = await callLogsService.getLeadCallLogs(leadId);
      for (const recording of missing) {
        if (saved.some((log) => log.recordingFileName === recording.fileName && log.recordingSize === recording.sizeBytes)) {
          this.rememberRecording(recording);
          continue;
        }
        // In turn with the others, so a call that just ended waits for one of these at most
        const sent = this.recordingWork.then(() => this.sendMissedRecording(leadId, recording)).catch(() => false);
        this.recordingWork = sent.then(() => {});
        if (!(await sent)) return;
      }
    } catch {
      // Looked for again the next time
    }
  }

  /** False when the server cannot take recordings now. */
  private async sendMissedRecording(leadId: string | number, recording: PhoneRecording): Promise<boolean> {
    const fileName = recording.fileName || '';
    const about = new URLSearchParams({
      endedAt: String(recording.lastModified || Date.now()),
      duration: String(recording.durationSeconds || 0),
    });
    if (/incoming/i.test(fileName)) about.set('direction', 'INCOMING');
    if (/outgoing/i.test(fileName)) about.set('direction', 'OUTGOING');
    const { status } = await sendRecording(`/api/leads/${leadId}/recordings?${about}`, recording, fileName);
    // 204: already saved. 400 and 415: not a recording that the server takes, also not the next time
    if (![200, 204, 400, 415].includes(status)) return false;
    this.rememberRecording(recording);
    if (status === 200) window.dispatchEvent(new CustomEvent('ssa-call-logs-updated', { detail: { leadId } }));
    return true;
  }

  private recordingKey(recording: RecordingMatchResult): string {
    return `${recording.fileName}|${recording.sizeBytes}|${recording.lastModified}`;
  }

  private getKnownRecordings(): string[] {
    try {
      const list = JSON.parse(localStorage.getItem(KNOWN_RECORDINGS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private rememberRecording(recording: RecordingMatchResult): void {
    try {
      localStorage.setItem(KNOWN_RECORDINGS_KEY, JSON.stringify([this.recordingKey(recording), ...this.getKnownRecordings()].slice(0, 1000)));
    } catch {}
  }

  private dispatchPostCallModal(detail: PostCallModalEventDetail): void {
    window.dispatchEvent(new CustomEvent('ssa_post_call_modal', { detail }));
  }

  private dispatchRecordingStatus(
    deviceCallId: string,
    recordingState: PostCallModalEventDetail['recordingState'],
    recordingFileName?: string,
    callLog?: CallLogDTO,
    recordingError?: string
  ): void {
    window.dispatchEvent(
      new CustomEvent('ssa_call_recording_status', {
        detail: { deviceCallId, recordingState, recordingFileName, callLog, recordingError },
      })
    );
  }

  public getOfflineQueueCounts(): { pendingCalls: number; pendingRecordings: number } {
    return {
      pendingCalls: this.getOfflineCallQueue().length,
      pendingRecordings: this.getOfflineRecordingQueue().length,
    };
  }

  private getOfflineCallQueue(): QueuedCallSyncItem[] {
    try {
      const raw = localStorage.getItem(OFFLINE_CALL_SYNC_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private saveOfflineCallQueue(items: QueuedCallSyncItem[]): void {
    try {
      localStorage.setItem(OFFLINE_CALL_SYNC_KEY, JSON.stringify(items.slice(-50)));
    } catch {}
  }

  private enqueueOfflineCallSync(item: QueuedCallSyncItem): void {
    const queue = this.getOfflineCallQueue();
    if (!queue.some((q) => q.payload.deviceCallId && q.payload.deviceCallId === item.payload.deviceCallId)) {
      queue.push(item);
      this.saveOfflineCallQueue(queue);
    }
  }

  public updateQueuedOfflineCall(deviceCallId: string, patch: { status?: CallStatus; notes?: string }): void {
    const queue = this.getOfflineCallQueue();
    let changed = false;
    for (const item of queue) {
      if (item.payload.deviceCallId === deviceCallId) {
        if (patch.status !== undefined) item.payload.status = patch.status;
        if (patch.notes !== undefined) item.payload.notes = patch.notes;
        changed = true;
      }
    }
    if (changed) this.saveOfflineCallQueue(queue);
  }

  private getOfflineRecordingQueue(): QueuedRecordingItem[] {
    try {
      const raw = localStorage.getItem(OFFLINE_RECORDING_QUEUE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private saveOfflineRecordingQueue(items: QueuedRecordingItem[]): void {
    try {
      localStorage.setItem(OFFLINE_RECORDING_QUEUE_KEY, JSON.stringify(items.slice(-30)));
    } catch {}
  }

  private enqueueOfflineRecording(item: QueuedRecordingItem): void {
    const queue = this.getOfflineRecordingQueue();
    if (!queue.some((q) => String(q.callLogId) === String(item.callLogId))) {
      queue.push(item);
      this.saveOfflineRecordingQueue(queue);
    }
  }

  public async processOfflineQueues(): Promise<void> {
    if (this.processingQueue || !navigator.onLine) return;
    const hasToken =
      localStorage.getItem('ssa_token') ||
      localStorage.getItem('id_token') ||
      localStorage.getItem('token');
    if (!hasToken) return;

    this.processingQueue = true;
    try {
      // 1. Retry queued call log syncs
      const callQueue = this.getOfflineCallQueue();
      if (callQueue.length > 0) {
        const settings = await this.getSettings();

        for (const queued of callQueue) {
          // Read again each time: a call or an outcome may have been added while another one was sent
          const isThis = (q: QueuedCallSyncItem) => q.queuedAt === queued.queuedAt && q.payload.deviceCallId === queued.payload.deviceCallId;
          const item = this.getOfflineCallQueue().find(isThis) || queued;
          try {
            const synced = await callLogsService.syncCallLog(item.payload);
            // A form still open for this call saves to the server from now on
            if (item.payload.deviceCallId) {
              this.dispatchRecordingStatus(item.payload.deviceCallId, 'QUEUED_OFFLINE', undefined, synced);
            }
            if (item.payload.durationSeconds > 0 && (settings.hasAudioPermission || settings.folderUri) && synced?.id) {
              this.enqueueOfflineRecording({
                callLogId: synced.id,
                deviceCallId: item.payload.deviceCallId || `queued-${item.queuedAt}`,
                phoneNumber: item.payload.phoneNumber,
                startedAtMs: item.startedAtMs,
                endedAtMs: item.endedAtMs,
                queuedAt: Date.now(),
              });
            }
          } catch (err: any) {
            if (!navigator.onLine || err?.isServerDown || !err?.response) continue; // stays for the next time
          }
          this.saveOfflineCallQueue(this.getOfflineCallQueue().filter((q) => !isThis(q)));
        }
      }

      // 2. Retry queued recording uploads
      const recQueue = this.getOfflineRecordingQueue();
      if (recQueue.length > 0 && this.isAndroidNative()) {
        const settings = await this.getSettings();
        if (settings.hasAudioPermission || settings.folderUri) {
          for (const rec of recQueue) {
            if (rec.notBefore && rec.notBefore > Date.now()) continue;
            let later: Partial<QueuedRecordingItem> | null = null;
            try {
              const match = await CallTrackingPlugin.findMatchingRecording({
                phoneNumber: rec.phoneNumber,
                startedAtMs: rec.startedAtMs,
                endedAtMs: rec.endedAtMs,
              });
              if (match.found) {
                const result = await uploadRecording(rec.callLogId, match, match.fileName || `recording_${rec.endedAtMs}.m4a`);
                if (result.state === 'OFFLINE') later = {};
                if (result.state === 'TOO_BIG' && result.tryLater) later = { notBefore: Date.now() + REFUSED_WAIT_MS };
              }
            } catch {
              later = {};
            }
            if (Date.now() - rec.queuedAt > KEEP_QUEUED_MS) later = null;
            // Read again: another call may have been added while this one was sent
            const others = this.getOfflineRecordingQueue().filter((q) => String(q.callLogId) !== String(rec.callLogId));
            this.saveOfflineRecordingQueue(later ? [...others, { ...rec, ...later }] : others);
          }
        }
      }

      window.dispatchEvent(new CustomEvent('ssa-call-logs-updated'));
    } finally {
      this.processingQueue = false;
    }
  }
}

export const callTrackingService = new CallTrackingService();
export default callTrackingService;

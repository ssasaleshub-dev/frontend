import axiosClient from './axiosClient';
import fileService from './fileService';

export interface ReminderTone {
  id: number;
  name: string;
  url: string;
  fileKey: string;
  isDefault: boolean;
  createdAt?: string;
}

export interface TonePreference {
  /** The user's own pick; null means they follow the admin's default. */
  toneId: number | null;
  /** The tone they will actually hear (null if no tones exist). */
  tone: ReminderTone | null;
}

const BASE = '/api/reminder-tones';

export const reminderToneService = {
  list: (): Promise<ReminderTone[]> => axiosClient.get(BASE),

  /** Uploads the audio file, then adds it to the tone list (admin only). */
  async upload(file: File): Promise<ReminderTone> {
    const uploaded = await fileService.uploadFile(file, 'tones');
    const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Tone';
    return axiosClient.post(BASE, { name, url: uploaded.url, fileKey: uploaded.key });
  },

  setDefault: (id: number): Promise<ReminderTone> => axiosClient.patch(`${BASE}/${id}/default`),

  remove: (id: number): Promise<void> => axiosClient.delete(`${BASE}/${id}`),

  getPreference: (): Promise<TonePreference> => axiosClient.get(`${BASE}/preference`),

  setPreference: (toneId: number | null): Promise<TonePreference> =>
    axiosClient.put(`${BASE}/preference`, { toneId }),
};

export default reminderToneService;

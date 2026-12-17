import { clearSavedLeads } from '../services/savedLeads';

/** Data belonging to the signed-in person; must not survive sign-out on a shared device. */
const USER_CACHE_KEYS = ['ssa_calendar_events_v2', 'ssa_notifications_v2', 'ssa_reminder_tone_url'];

export function clearUserCaches(): void {
  USER_CACHE_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // storage unavailable
    }
  });
  clearSavedLeads();
}

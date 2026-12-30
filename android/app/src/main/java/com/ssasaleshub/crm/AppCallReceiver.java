package com.ssasaleshub.crm;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.telephony.TelephonyManager;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;

/**
 * Notes when a call that staff start from the app begins and ends. Android freezes the app about a minute after the phone's
 * call screen took its place, and still wakes this receiver at the right moment. Other calls are not noted.
 */
public class AppCallReceiver extends BroadcastReceiver {

    static final String KEY_CALL_STARTED_MS = "app_call_started_ms";
    private static final String KEY_CALL_INCOMING = "app_call_incoming";
    /** A call that starts later than this after staff tapped Call is another call. */
    private static final long DIAL_WITHIN_MS = 5L * 60L * 1000L;
    /** Dialled this soon after the tap the call is surely with the lead; later it may be with somebody else. */
    private static final long DIALLED_AT_ONCE_MS = 10_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(intent.getAction())) {
            onCallState(context, intent.getStringExtra(TelephonyManager.EXTRA_STATE));
        }
    }

    /** Also called by the open app, for phones that do not wake the receiver; the first of the two counts. */
    static void onCallState(Context context, String state) {
        SharedPreferences prefs = context.getSharedPreferences(CallTrackingPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        long tappedMs = prefs.getLong(CallTrackingPlugin.KEY_ACTIVE_LEAD_STARTED_MS, 0L);
        if (state == null || tappedMs == 0L || hasCallLog(context)) return;

        long nowMs = System.currentTimeMillis();
        long startedMs = prefs.getLong(KEY_CALL_STARTED_MS, 0L);
        if (!TelephonyManager.EXTRA_STATE_IDLE.equals(state)) {
            if (startedMs == 0L) {
                prefs
                    .edit()
                    .putLong(KEY_CALL_STARTED_MS, nowMs)
                    .putBoolean(KEY_CALL_INCOMING, TelephonyManager.EXTRA_STATE_RINGING.equals(state))
                    .apply();
            }
            return;
        }
        if (startedMs == 0L) return;

        SharedPreferences.Editor edit = prefs.edit().remove(KEY_CALL_STARTED_MS);
        String phone = prefs.getString(CallTrackingPlugin.KEY_ACTIVE_LEAD_PHONE, "");
        if (!prefs.getBoolean(KEY_CALL_INCOMING, false) && startedMs - tappedMs <= DIAL_WITHIN_MS && !phone.isBlank()) {
            JSObject call = CallTrackingPlugin.buildCallPayload(
                (startedMs - tappedMs <= DIALLED_AT_ONCE_MS ? "android-direct-" : "android-fallback-") + startedMs,
                prefs.getString(CallTrackingPlugin.KEY_ACTIVE_LEAD_ID, null),
                phone,
                "OUTGOING",
                Math.max(1L, (nowMs - startedMs) / 1000L),
                startedMs,
                nowMs
            );
            // One tap on Call is one call: the next one may be private
            edit
                .putString(CallTrackingPlugin.KEY_PENDING_CALL_JSON, call.toString())
                .remove(CallTrackingPlugin.KEY_ACTIVE_LEAD_ID)
                .remove(CallTrackingPlugin.KEY_ACTIVE_LEAD_PHONE)
                .remove(CallTrackingPlugin.KEY_ACTIVE_LEAD_STARTED_MS);
        }
        edit.apply();
    }

    /** With the call log allowed, calls are read from there. */
    private static boolean hasCallLog(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED;
    }
}

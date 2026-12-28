package com.ssasaleshub.crm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.telephony.TelephonyManager;
import java.util.concurrent.atomic.AtomicBoolean;

/** Android wakes this when a call ends, also while the app is closed, so staff can be asked for the call status. */
public class CallEndReceiver extends BroadcastReceiver {

    private static final String KEY_IN_CALL = "popup_in_call";
    /** Android allows a receiver about 10 seconds. */
    private static final long MAX_WORK_MS = 9_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!TelephonyManager.ACTION_PHONE_STATE_CHANGED.equals(intent.getAction())) return;
        String state = intent.getStringExtra(TelephonyManager.EXTRA_STATE);
        if (state == null) return;

        SharedPreferences prefs = CallPopup.prefs(context);
        if (!TelephonyManager.EXTRA_STATE_IDLE.equals(state)) {
            prefs.edit().putBoolean(KEY_IN_CALL, true).apply();
            return;
        }
        // Android sends the end of a call twice
        if (!prefs.getBoolean(KEY_IN_CALL, false)) return;
        prefs.edit().putBoolean(KEY_IN_CALL, false).apply();
        if (!CallPopup.isReady(context)) return;

        PendingResult result = goAsync();
        AtomicBoolean finished = new AtomicBoolean(false);
        Runnable finish = () -> {
            if (finished.compareAndSet(false, true)) result.finish();
        };
        new Handler(Looper.getMainLooper()).postDelayed(finish, MAX_WORK_MS);
        Context app = context.getApplicationContext();
        new Thread(() -> {
            try {
                CallPopup.askAboutLastCall(app);
            } catch (Exception ignored) {
                // The app asks the next time it is opened
            } finally {
                finish.run();
            }
        }).start();
    }
}

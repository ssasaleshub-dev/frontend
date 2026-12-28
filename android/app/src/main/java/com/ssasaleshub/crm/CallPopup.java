package com.ssasaleshub.crm;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.os.Build;
import android.os.Bundle;
import android.provider.CallLog;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.json.JSONObject;

/**
 * Asks for the call status right after a call with a lead: a popup over the screen, or a notification when the phone
 * does not let the popup open. While the app itself is on the screen it asks there instead.
 */
final class CallPopup {

    static final String EXTRA_DEVICE_CALL_ID = "deviceCallId";
    static final String EXTRA_CALL_LOG_ID = "callLogId";
    static final String EXTRA_NAME = "name";
    static final String EXTRA_PHONE = "phone";
    static final String EXTRA_DIRECTION = "direction";
    static final String EXTRA_DURATION = "duration";
    static final String EXTRA_STATUS = "status";
    static final String EXTRA_NOTES = "notes";

    private static final String KEY_TOKEN = "session_token";
    private static final String KEY_BASE_URL = "session_base_url";
    private static final String KEY_ANSWERED = "answered_call_ids";
    private static final String KEY_LAST_CHECKED = "popup_last_checked";
    private static final String CHANNEL_ID = "call_status";
    private static final int NOTIFICATION_ID = 7301;
    private static final long RECENT_MS = 2L * 60L * 1000L;

    /** The app's own screen is in front. */
    static volatile boolean appVisible = false;
    /** The call the popup is showing right now. */
    static volatile String shownCallId = null;

    /** Held while a call is being saved, so the app and the popup never save or ask about the same call together. */
    private static final Object ONE_ASKS = new Object();

    private CallPopup() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(CallTrackingPlugin.PREFS_NAME, Context.MODE_PRIVATE);
    }

    static void saveSession(Context context, String token, String baseUrl) {
        SharedPreferences.Editor edit = prefs(context).edit();
        if (token == null || token.isBlank() || baseUrl == null || !baseUrl.startsWith("https://")) {
            edit.remove(KEY_TOKEN).remove(KEY_BASE_URL);
            cancelAllNotifications(context);
        } else {
            edit.putString(KEY_TOKEN, token).putString(KEY_BASE_URL, baseUrl.endsWith("/") ? baseUrl : baseUrl + "/");
        }
        edit.apply();
    }

    static boolean isReady(Context context) {
        return prefs(context).getString(KEY_TOKEN, null) != null
            && prefs(context).getLong(CallTrackingPlugin.KEY_CALL_LOG_SINCE_MS, 0L) > 0L
            && ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED;
    }

    /** Runs off the main thread. */
    static void askAboutLastCall(Context context) throws Exception {
        // The phone writes the finished call to its list a moment after it ends
        Intent call = null;
        for (int look = 0; call == null && look < 3; look++) {
            Thread.sleep(1500L);
            call = lastCall(context);
        }
        if (call == null) return;

        String id = call.getStringExtra(EXTRA_DEVICE_CALL_ID);
        String phone = call.getStringExtra(EXTRA_PHONE);
        if (phone == null || phone.isBlank()) return;

        // Mobile data is often off during a call and comes back some seconds later
        for (int left = 2; ; left--) {
            try {
                synchronized (ONE_ASKS) {
                    if (appVisible || isAnswered(context, id) || !saveCall(context, call, id, phone)) return;
                }
                break;
            } catch (IOException e) {
                if (left == 0) throw e;
                Thread.sleep(2000L);
            }
        }

        if (Settings.canDrawOverlays(context)) {
            try {
                context.startActivity(call);
            } catch (Exception ignored) {
            }
            // Some phones block the popup without an error, and a locked phone does not show it
            Thread.sleep(1500L);
            if (id.equals(shownCallId)) return;
        }
        if (!isAnswered(context, id)) notifyAbout(context, call);
    }

    /** False for a private number: nothing is saved and nothing is shown. */
    private static boolean saveCall(Context context, Intent call, String id, String phone) throws Exception {
        JSONObject lead = send(context, "POST", "api/call-logs/match", new JSONObject().put("phoneNumber", phone));
        SharedPreferences p = prefs(context);
        p.edit().putString(KEY_LAST_CHECKED, id).apply();
        if (!lead.optBoolean("matched")) return false;

        long startedMs = call.getLongExtra("startedMs", 0L);
        int duration = call.getIntExtra(EXTRA_DURATION, 0);
        String direction = call.getStringExtra(EXTRA_DIRECTION);
        String clientStatus = clientCallStatus(direction);
        // A call started from a lead page belongs to that lead, also when the person has several
        long openedMs = p.getLong(CallTrackingPlugin.KEY_ACTIVE_LEAD_STARTED_MS, 0L);
        boolean fromApp = openedMs > 0 && startedMs >= openedMs - 60_000L
            && CallTrackingPlugin.phonesMatch(phone, p.getString(CallTrackingPlugin.KEY_ACTIVE_LEAD_PHONE, null));
        String openedLead = fromApp ? p.getString(CallTrackingPlugin.KEY_ACTIVE_LEAD_ID, null) : null;

        JSONObject saved = send(context, "POST", "api/call-logs/sync", new JSONObject()
            .put("leadId", openedLead != null ? openedLead : lead.optString("leadId"))
            .put("phoneNumber", phone)
            .put("direction", direction)
            .put("status", clientStatus != null ? clientStatus : duration > 0 ? "CONNECTED" : "NOT_ANSWERED")
            .put("durationSeconds", duration)
            .put("startedAt", CallTrackingPlugin.toIsoString(startedMs))
            .put("endedAt", CallTrackingPlugin.toIsoString(startedMs + duration * 1000L))
            .put("deviceCallId", id));
        call.putExtra(EXTRA_CALL_LOG_ID, saved.getString("id"));
        call.putExtra(EXTRA_NAME, lead.optString("leadName"));
        call.putExtra(EXTRA_STATUS, saved.optString("status"));
        return true;
    }

    /** True when the app should ask about this call; the popup and its notification then leave it alone. */
    static boolean takeForApp(Context context, String deviceCallId) {
        synchronized (ONE_ASKS) {
            if (isAnswered(context, deviceCallId) || deviceCallId.equals(shownCallId)) return false;
            markAnswered(context, deviceCallId);
        }
        cancelNotification(context, deviceCallId);
        return true;
    }

    /** A call from the client has one outcome: missed when nobody picked up, connected when it was answered. Null for calls staff made. */
    static String clientCallStatus(String direction) {
        if ("MISSED".equals(direction)) return "MISSED";
        return "INCOMING".equals(direction) ? "CONNECTED" : null;
    }

    /** The call that just ended. Null while the phone has not written it yet, or when it was already checked. */
    private static Intent lastCall(Context context) {
        long now = System.currentTimeMillis();
        long since = Math.max(prefs(context).getLong(CallTrackingPlugin.KEY_CALL_LOG_SINCE_MS, now), now - 24L * 60L * 60L * 1000L);
        String[] columns = {
            CallLog.Calls._ID, CallLog.Calls.NUMBER, CallLog.Calls.TYPE, CallLog.Calls.DATE, CallLog.Calls.DURATION,
        };
        try (Cursor cursor = context.getContentResolver().query(
            CallLog.Calls.CONTENT_URI, columns, CallLog.Calls.DATE + " >= ?", new String[] { String.valueOf(since) }, CallLog.Calls.DATE + " DESC"
        )) {
            if (cursor == null || !cursor.moveToFirst()) return null;
            long startedMs = cursor.getLong(3);
            int duration = cursor.getInt(4);
            // Ringing time is not in the duration, so a long unanswered call may look a little older
            if (now - (startedMs + duration * 1000L) > RECENT_MS) return null;
            String id = CallTrackingPlugin.callId(cursor.getString(0), startedMs);
            if (isAnswered(context, id) || id.equals(prefs(context).getString(KEY_LAST_CHECKED, null))) return null;
            return new Intent(context, CallStatusActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION)
                .putExtra(EXTRA_DEVICE_CALL_ID, id)
                .putExtra(EXTRA_PHONE, cursor.getString(1))
                .putExtra(EXTRA_DIRECTION, CallTrackingPlugin.mapCallType(cursor.getInt(2)))
                .putExtra("startedMs", startedMs)
                .putExtra(EXTRA_DURATION, duration);
        }
    }

    static void notifyAbout(Context context, Intent call) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL_ID, "Call status", NotificationManager.IMPORTANCE_HIGH));
        }
        String id = call.getStringExtra(EXTRA_DEVICE_CALL_ID);
        Intent open = new Intent(context, CallStatusActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Bundle extras = call.getExtras();
        if (extras != null) open.putExtras(extras);
        String title = "MISSED".equals(call.getStringExtra(EXTRA_DIRECTION)) ? "Missed call from " : "Call ended: ";
        manager.notify(id, NOTIFICATION_ID, new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.notification_icon_color))
            .setContentTitle(title + nameOf(call))
            .setContentText("Tap to add the call status")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .build());
    }

    static void cancelNotification(Context context, String deviceCallId) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(deviceCallId, NOTIFICATION_ID);
    }

    private static void cancelAllNotifications(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        for (StatusBarNotification one : manager.getActiveNotifications()) {
            if (one.getId() == NOTIFICATION_ID) manager.cancel(one.getTag(), NOTIFICATION_ID);
        }
    }

    static String nameOf(Intent call) {
        String name = call.getStringExtra(EXTRA_NAME);
        return name == null || name.isBlank() ? call.getStringExtra(EXTRA_PHONE) : name;
    }

    static synchronized void markAnswered(Context context, String deviceCallId) {
        List<String> ids = new ArrayList<>(answered(context));
        ids.remove(deviceCallId);
        ids.add(0, deviceCallId);
        prefs(context).edit().putString(KEY_ANSWERED, String.join(",", ids.subList(0, Math.min(ids.size(), 100)))).apply();
    }

    static boolean isAnswered(Context context, String deviceCallId) {
        return answered(context).contains(deviceCallId);
    }

    private static List<String> answered(Context context) {
        return Arrays.asList(prefs(context).getString(KEY_ANSWERED, "").split(","));
    }

    static JSONObject send(Context context, String method, String path, JSONObject body) throws Exception {
        SharedPreferences p = prefs(context);
        String token = p.getString(KEY_TOKEN, null);
        if (token == null) throw new IOException("Not signed in");
        HttpURLConnection http = (HttpURLConnection) new URL(p.getString(KEY_BASE_URL, "") + path).openConnection();
        try {
            http.setRequestMethod(method);
            http.setConnectTimeout(5_000);
            http.setReadTimeout(8_000);
            http.setDoOutput(true);
            http.setRequestProperty("Content-Type", "application/json");
            http.setRequestProperty("Accept", "application/json");
            http.setRequestProperty("Authorization", "Bearer " + token);
            try (OutputStream out = http.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = http.getResponseCode();
            if (status == 401) saveSession(context, null, null);
            if (status < 200 || status >= 300) throw new IOException("Server answered " + status);
            try (InputStream in = http.getInputStream(); ByteArrayOutputStream all = new ByteArrayOutputStream()) {
                byte[] part = new byte[4096];
                for (int n; (n = in.read(part)) != -1; ) all.write(part, 0, n);
                return new JSONObject(new String(all.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            http.disconnect();
        }
    }
}

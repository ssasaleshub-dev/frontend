package com.ssasaleshub.crm;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.CallLog;
import android.provider.MediaStore;
import android.provider.Settings;
import android.telephony.PhoneStateListener;
import android.telephony.TelephonyCallback;
import android.telephony.TelephonyManager;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.util.PermissionHelper;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "CallTrackingPlugin",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_PHONE_STATE }, alias = "phoneState"),
        @Permission(strings = { Manifest.permission.READ_CALL_LOG }, alias = "callLog"),
        @Permission(strings = { Manifest.permission.READ_MEDIA_AUDIO }, alias = "audioMedia"),
        @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = "legacyStorage")
    }
)
public class CallTrackingPlugin extends Plugin {

    static final String PREFS_NAME = "ssa_call_tracking_prefs";
    private static final String KEY_FOLDER_URI = "recording_folder_uri";
    private static final String KEY_FOLDER_NAME = "recording_folder_name";
    private static final String KEY_LAST_PROCESSED_CALL_ID = "last_processed_call_id";
    private static final String KEY_PENDING_CALL_JSON = "pending_call_ended_json";
    static final String KEY_ACTIVE_LEAD_ID = "active_lead_id";
    static final String KEY_ACTIVE_LEAD_PHONE = "active_lead_phone";
    static final String KEY_ACTIVE_LEAD_STARTED_MS = "active_lead_started_ms";
    static final String KEY_CALL_LOG_SINCE_MS = "call_log_since_ms";

    private static final long MAX_RECORDING_BYTES = 25L * 1024L * 1024L;
    /** A call that starts later than this after staff tapped Call is another call. */
    private static final long DIAL_WITHIN_MS = 5L * 60L * 1000L;

    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private boolean listenerStarted = false;
    private int lastCallState = TelephonyManager.CALL_STATE_IDLE;
    private long activeCallStateStartMs = 0L;
    private boolean activeCallIncoming = false;

    private TelephonyCallback telephonyCallback;
    @SuppressWarnings("deprecation")
    private PhoneStateListener legacyPhoneStateListener;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean hasPhonePermission() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_PHONE_STATE)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasAudioPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_EXTERNAL_STORAGE)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasCallLogPermission() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_CALL_LOG)
            == PackageManager.PERMISSION_GRANTED;
    }

    /** The call log still has to be allowed. Never asked for in an app version that has no READ_CALL_LOG in its manifest. */
    private boolean needsCallLog() {
        return !hasCallLogPermission() && PermissionHelper.hasDefinedPermission(getContext(), Manifest.permission.READ_CALL_LOG);
    }

    /** Calls made before the call log was allowed are never read. */
    private long callLogSinceMs() {
        long since = prefs().getLong(KEY_CALL_LOG_SINCE_MS, 0L);
        if (since == 0L) {
            since = System.currentTimeMillis();
            prefs().edit().putLong(KEY_CALL_LOG_SINCE_MS, since).apply();
        }
        return since;
    }

    @PluginMethod
    public void getSettings(PluginCall call) {
        SharedPreferences p = prefs();
        String uriStr = p.getString(KEY_FOLDER_URI, null);
        String folderName = p.getString(KEY_FOLDER_NAME, null);

        // Verify persisted SAF permission is still valid
        if (uriStr != null) {
            try {
                Uri uri = Uri.parse(uriStr);
                DocumentFile df = DocumentFile.fromTreeUri(getContext(), uri);
                if (df == null || !df.exists()) {
                    folderName = p.getString(KEY_FOLDER_NAME, "Selected Folder");
                }
            } catch (Exception ignored) {
            }
        }

        JSObject ret = new JSObject();
        ret.put("folderUri", uriStr);
        ret.put("folderName", folderName);
        ret.put("hasPhonePermission", hasPhonePermission());
        ret.put("hasAudioPermission", hasAudioPermission());
        ret.put("hasCallLogPermission", hasCallLogPermission());
        ret.put("needsCallLog", needsCallLog());
        ret.put("canShowPopup", Settings.canDrawOverlays(getContext()));
        ret.put("listenerStarted", listenerStarted);
        call.resolve(ret);
    }

    /** The popup after a call works while the app is closed, so it needs the sign-in here too. No token: signed out. */
    @PluginMethod
    public void setSession(PluginCall call) {
        CallPopup.saveSession(getContext(), call.getString("token"), call.getString("baseUrl"));
        call.resolve();
    }

    /** The app asks for this call's status itself, unless the popup already did. */
    @PluginMethod
    public void takeCall(PluginCall call) {
        String deviceCallId = call.getString("deviceCallId", "");
        ioExecutor.execute(() -> call.resolve(new JSObject().put("ok", CallPopup.takeForApp(getContext(), deviceCallId))));
    }

    /** Opens the phone setting "Display over other apps" for this app. */
    @PluginMethod
    public void openPopupSettings(PluginCall call) {
        Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app));
        } catch (Exception e) {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        }
        call.resolve();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        CallPopup.appVisible = true;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        CallPopup.appVisible = false;
    }

    @PluginMethod
    public void requestCallPermissions(PluginCall call) {
        List<String> missing = new ArrayList<>();
        if (!hasPhonePermission()) missing.add("phoneState");
        if (needsCallLog()) missing.add("callLog");
        if (!hasAudioPermission()) missing.add(Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ? "audioMedia" : "legacyStorage");
        if (missing.isEmpty()) {
            onPermissionsResult(call);
        } else {
            requestPermissionForAliases(missing.toArray(new String[0]), call, "onPermissionsResult");
        }
    }

    @PermissionCallback
    private void onPermissionsResult(PluginCall call) {
        boolean phoneOk = hasPhonePermission() || getPermissionState("phoneState") == PermissionState.GRANTED;
        boolean audioOk = hasAudioPermission()
            || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? getPermissionState("audioMedia") == PermissionState.GRANTED
                : getPermissionState("legacyStorage") == PermissionState.GRANTED);
        if (phoneOk) {
            startPhoneListenerInternal();
        }
        if (hasCallLogPermission()) {
            callLogSinceMs();
        }
        JSObject ret = new JSObject();
        ret.put("hasPhonePermission", phoneOk);
        ret.put("hasAudioPermission", audioOk);
        ret.put("hasCallLogPermission", hasCallLogPermission());
        ret.put("needsCallLog", needsCallLog());
        call.resolve(ret);
    }

    @PluginMethod
    public void pickRecordingFolder(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
            );
            startActivityForResult(call, intent, "handleFolderPickerResult");
        } catch (Exception e) {
            call.reject("Unable to open folder picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void handleFolderPickerResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            call.reject("No folder URI returned");
            return;
        }

        try {
            int takeFlags = result.getData().getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION;
            if (takeFlags == 0) {
                takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION;
            }
            getContext().getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
        } catch (Exception ignored) {
        }

        String folderName = "Call Recordings";
        try {
            DocumentFile doc = DocumentFile.fromTreeUri(getContext(), treeUri);
            if (doc != null && doc.getName() != null && !doc.getName().isBlank()) {
                folderName = doc.getName();
            } else if (treeUri.getLastPathSegment() != null) {
                String seg = treeUri.getLastPathSegment();
                int colonIdx = seg.indexOf(':');
                folderName = colonIdx >= 0 && colonIdx + 1 < seg.length() ? seg.substring(colonIdx + 1) : seg;
            }
        } catch (Exception ignored) {
        }

        prefs()
            .edit()
            .putString(KEY_FOLDER_URI, treeUri.toString())
            .putString(KEY_FOLDER_NAME, folderName)
            .apply();

        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        ret.put("folderUri", treeUri.toString());
        ret.put("folderName", folderName);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearRecordingFolder(PluginCall call) {
        String uriStr = prefs().getString(KEY_FOLDER_URI, null);
        if (uriStr != null) {
            try {
                getContext().getContentResolver().releasePersistableUriPermission(
                    Uri.parse(uriStr),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                );
            } catch (Exception ignored) {
            }
        }
        prefs().edit().remove(KEY_FOLDER_URI).remove(KEY_FOLDER_NAME).apply();
        call.resolve(new JSObject().put("cleared", true));
    }

    @PluginMethod
    public void setActiveLeadContext(PluginCall call) {
        String leadId = call.getString("leadId", null);
        String phoneNumber = call.getString("phoneNumber", "");
        long startedAtMs = System.currentTimeMillis();

        prefs()
            .edit()
            .putString(KEY_ACTIVE_LEAD_ID, leadId)
            .putString(KEY_ACTIVE_LEAD_PHONE, phoneNumber)
            .putLong(KEY_ACTIVE_LEAD_STARTED_MS, startedAtMs)
            .apply();

        call.resolve(new JSObject().put("ok", true));
    }

    @PluginMethod
    public void clearActiveLeadContext(PluginCall call) {
        prefs()
            .edit()
            .remove(KEY_ACTIVE_LEAD_ID)
            .remove(KEY_ACTIVE_LEAD_PHONE)
            .remove(KEY_ACTIVE_LEAD_STARTED_MS)
            .apply();
        call.resolve(new JSObject().put("ok", true));
    }

    @PluginMethod
    public void startPhoneStateListener(PluginCall call) {
        if (!hasPhonePermission()) {
            call.resolve(new JSObject().put("started", false).put("reason", "MISSING_PERMISSION"));
            return;
        }
        startPhoneListenerInternal();
        call.resolve(new JSObject().put("started", listenerStarted));
    }

    @PluginMethod
    public void getPendingCallEnded(PluginCall call) {
        String raw = prefs().getString(KEY_PENDING_CALL_JSON, null);
        if (raw == null || raw.isBlank()) {
            call.resolve(new JSObject().put("hasPending", false));
            return;
        }
        try {
            JSObject parsed = new JSObject(raw);
            parsed.put("hasPending", true);
            call.resolve(parsed);
        } catch (Exception e) {
            call.resolve(new JSObject().put("hasPending", false));
        }
    }

    @PluginMethod
    public void acknowledgeCallEnded(PluginCall call) {
        prefs().edit().remove(KEY_PENDING_CALL_JSON).apply();
        call.resolve(new JSObject().put("ok", true));
    }

    @PluginMethod
    public void checkRecentCallLog(PluginCall call) {
        ioExecutor.execute(() -> {
            JSObject detected = queryLatestUnprocessedCall();
            if (detected == null) {
                call.resolve(new JSObject().put("found", false));
                return;
            }
            detected.put("found", true);
            call.resolve(detected);
        });
    }

    /** Finished calls of the last day (oldest first), also the ones made or received while the app was closed. */
    @PluginMethod
    public void getRecentCalls(PluginCall call) {
        ioExecutor.execute(() -> {
            List<JSObject> found = new ArrayList<>();
            if (hasCallLogPermission()) {
                long now = System.currentTimeMillis();
                long since = Math.max(callLogSinceMs(), now - 24L * 60L * 60L * 1000L);
                SharedPreferences p = prefs();
                String activeLeadId = p.getString(KEY_ACTIVE_LEAD_ID, null);
                String activeLeadPhone = p.getString(KEY_ACTIVE_LEAD_PHONE, null);
                long activeStartedMs = p.getLong(KEY_ACTIVE_LEAD_STARTED_MS, 0L);
                String[] projection = new String[] {
                    CallLog.Calls._ID,
                    CallLog.Calls.NUMBER,
                    CallLog.Calls.TYPE,
                    CallLog.Calls.DATE,
                    CallLog.Calls.DURATION
                };
                try (Cursor cursor = getContext().getContentResolver().query(
                    CallLog.Calls.CONTENT_URI,
                    projection,
                    CallLog.Calls.DATE + " >= ?",
                    new String[] { String.valueOf(since) },
                    CallLog.Calls.DATE + " DESC"
                )) {
                    while (cursor != null && cursor.moveToNext() && found.size() < 50) {
                        String number = cursor.getString(1);
                        long dateMs = cursor.getLong(3);
                        long durationSec = cursor.getLong(4);
                        boolean fromApp = activeStartedMs > 0 && dateMs >= activeStartedMs - 60_000L && phonesMatch(number, activeLeadPhone);
                        found.add(0, buildCallPayload(
                            callId(cursor.getString(0), dateMs),
                            fromApp ? activeLeadId : null,
                            number,
                            mapCallType(cursor.getInt(2)),
                            durationSec,
                            dateMs,
                            dateMs + durationSec * 1000L
                        ));
                    }
                } catch (Exception ignored) {
                }
            }
            JSArray calls = new JSArray();
            for (JSObject one : found) calls.put(one);
            call.resolve(new JSObject().put("calls", calls));
        });
    }

    @PluginMethod
    public void findMatchingRecording(PluginCall call) {
        String folderUriStr = prefs().getString(KEY_FOLDER_URI, null);
        boolean audioPerm = hasAudioPermission();
        if (!audioPerm && (folderUriStr == null || folderUriStr.isBlank())) {
            call.resolve(new JSObject().put("found", false).put("reason", "NO_FOLDER"));
            return;
        }

        String phoneNumber = call.getString("phoneNumber", "");
        long startedAtMs = call.getLong("startedAtMs", 0L);
        long endedAtMs = call.getLong("endedAtMs", System.currentTimeMillis());

        ioExecutor.execute(() -> {
            try {
                // 1. Try Automatic MediaStore detection first (no manual folder needed)
                if (audioPerm) {
                    JSObject autoMatch = findRecordingViaMediaStore(phoneNumber, startedAtMs, endedAtMs);
                    if (autoMatch != null) {
                        call.resolve(autoMatch);
                        return;
                    }
                }

                // 2. Fallback to Manual SAF Folder if configured
                if (folderUriStr != null && !folderUriStr.isBlank()) {
                    JSObject safMatch = findRecordingViaSafFolder(folderUriStr, phoneNumber, startedAtMs, endedAtMs);
                    call.resolve(safMatch);
                    return;
                }

                call.resolve(new JSObject().put("found", false).put("reason", "NO_MATCH"));
            } catch (Exception e) {
                call.resolve(new JSObject().put("found", false).put("reason", e.getMessage()));
            }
        });
    }

    private JSObject findRecordingViaMediaStore(String phoneNumber, long startedAtMs, long endedAtMs) {
        String targetDigits = normalizeLastDigits(phoneNumber, 10);
        String targetTail7 = normalizeLastDigits(phoneNumber, 7);
        long windowStart = (startedAtMs > 0 ? Math.min(startedAtMs, endedAtMs) : endedAtMs) - 30_000L;
        long windowEnd = endedAtMs + 45_000L;

        String pathCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? MediaStore.Audio.Media.RELATIVE_PATH
            : MediaStore.Audio.Media.DATA;

        String[] projection = new String[] {
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATE_MODIFIED,
            MediaStore.Audio.Media.DATE_ADDED,
            pathCol
        };

        long bestId = -1L;
        String bestName = null;
        String bestMime = null;
        long bestModMs = 0L;
        long bestSize = 0L;
        long bestScore = Long.MAX_VALUE;

        try (Cursor cursor = getContext().getContentResolver().query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection,
            null,
            null,
            MediaStore.Audio.Media.DATE_MODIFIED + " DESC"
        )) {
            if (cursor == null || !cursor.moveToFirst()) return null;

            int checked = 0;
            do {
                long id = cursor.getLong(0);
                String name = cursor.getString(1);
                String mime = cursor.getString(2);
                long size = cursor.getLong(3);
                long modSec = cursor.getLong(4);
                long addSec = cursor.getLong(5);
                String relPath = cursor.getString(6);

                long modMs = modSec > 0 ? modSec * 1000L : addSec * 1000L;
                if (modMs <= 0 || size <= 0) {
                    checked++;
                    continue;
                }

                // Since results are sorted descending, stop once older than 20 minutes before call end
                if (modMs < endedAtMs - 20L * 60L * 1000L) {
                    break;
                }

                String safeName = name != null ? name : "";
                String nameDigits = digitsOnly(safeName);
                boolean phoneMatches =
                    (!targetDigits.isEmpty() && nameDigits.contains(targetDigits)) ||
                    (!targetTail7.isEmpty() && targetTail7.length() >= 7 && nameDigits.contains(targetTail7));

                String lowerPath = (relPath != null ? relPath : "").toLowerCase(Locale.US);
                boolean isCallRecPath =
                    lowerPath.contains("call")
                        || lowerPath.contains("rec")
                        || lowerPath.contains("sound_recorder")
                        || lowerPath.contains("voice");

                boolean inStrictWindow = modMs >= windowStart && modMs <= windowEnd;
                boolean inWidePhoneWindow = phoneMatches && Math.abs(endedAtMs - modMs) <= 15L * 60L * 1000L;

                if (inWidePhoneWindow || (inStrictWindow && (isCallRecPath || lowerPath.isEmpty()))) {
                    long distance = Math.abs(endedAtMs - modMs);
                    long score = phoneMatches ? distance : (isCallRecPath ? distance + 30_000L : distance + 120_000L);
                    if (score < bestScore) {
                        bestScore = score;
                        bestId = id;
                        bestName = safeName;
                        bestMime = mime;
                        bestModMs = modMs;
                        bestSize = size;
                    }
                }

                checked++;
            } while (cursor.moveToNext() && checked < 100);
        } catch (Exception ignored) {
            return null;
        }

        if (bestId == -1L || bestSize > MAX_RECORDING_BYTES) {
            return null;
        }

        try {
            Uri uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, bestId);
            byte[] bytes = readBytes(getContext().getContentResolver(), uri);
            if (bytes == null || bytes.length == 0) return null;

            String fileName = (bestName != null && !bestName.isBlank()) ? bestName : ("call_" + endedAtMs + ".m4a");
            String mime = (bestMime != null && !bestMime.isBlank()) ? bestMime : inferAudioMimeType(fileName);
            String base64Data = Base64.encodeToString(bytes, Base64.NO_WRAP);

            JSObject ret = new JSObject();
            ret.put("found", true);
            ret.put("source", "AUTO_MEDIASTORE");
            ret.put("fileName", fileName);
            ret.put("mimeType", mime);
            ret.put("sizeBytes", bytes.length);
            ret.put("lastModified", bestModMs);
            ret.put("base64Data", base64Data);
            return ret;
        } catch (OutOfMemoryError oom) {
            System.gc();
            return null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private JSObject findRecordingViaSafFolder(
        String folderUriStr,
        String phoneNumber,
        long startedAtMs,
        long endedAtMs
    ) throws Exception {
        Uri treeUri = Uri.parse(folderUriStr);
        DocumentFile root = DocumentFile.fromTreeUri(getContext(), treeUri);
        if (root == null || !root.exists()) {
            return new JSObject().put("found", false).put("reason", "FOLDER_UNAVAILABLE");
        }

        List<DocumentFile> audioFiles = new ArrayList<>();
        collectAudioFiles(root, audioFiles, 0, 250);

        String targetDigits = normalizeLastDigits(phoneNumber, 10);
        String targetTail7 = normalizeLastDigits(phoneNumber, 7);

        long windowStart = (startedAtMs > 0 ? Math.min(startedAtMs, endedAtMs) : endedAtMs) - 30_000L;
        long windowEnd = endedAtMs + 45_000L;

        DocumentFile bestFile = null;
        long bestScore = Long.MAX_VALUE;

        for (DocumentFile f : audioFiles) {
            long mod = f.lastModified();
            String name = f.getName() != null ? f.getName() : "";
            String nameDigits = digitsOnly(name);

            boolean phoneMatches =
                (!targetDigits.isEmpty() && nameDigits.contains(targetDigits)) ||
                (!targetTail7.isEmpty() && targetTail7.length() >= 7 && nameDigits.contains(targetTail7));

            boolean inStrictWindow = mod >= windowStart && mod <= windowEnd;
            boolean inWidePhoneWindow = phoneMatches && Math.abs(endedAtMs - mod) <= 15L * 60L * 1000L;

            if (!inStrictWindow && !inWidePhoneWindow) {
                continue;
            }

            long distance = Math.abs(endedAtMs - mod);
            // Prefer phone-matched files over timestamp-only matches
            long score = phoneMatches ? distance : (distance + 60_000L);
            if (score < bestScore) {
                bestScore = score;
                bestFile = f;
            }
        }

        if (bestFile == null) {
            return new JSObject().put("found", false).put("reason", "NO_MATCH");
        }

        long length = bestFile.length();
        if (length > MAX_RECORDING_BYTES) {
            return new JSObject().put("found", false).put("reason", "FILE_TOO_LARGE");
        }

        byte[] bytes = readBytes(getContext().getContentResolver(), bestFile.getUri());
        if (bytes == null || bytes.length == 0) {
            return new JSObject().put("found", false).put("reason", "EMPTY_FILE");
        }

        String fileName = bestFile.getName() != null ? bestFile.getName() : ("call_" + endedAtMs + ".m4a");
        String mime = bestFile.getType();
        if (mime == null || mime.isBlank()) {
            mime = inferAudioMimeType(fileName);
        }

        String base64Data;
        try {
            base64Data = Base64.encodeToString(bytes, Base64.NO_WRAP);
        } catch (OutOfMemoryError oom) {
            System.gc();
            return new JSObject().put("found", false).put("reason", "OUT_OF_MEMORY");
        }

        JSObject ret = new JSObject();
        ret.put("found", true);
        ret.put("source", "MANUAL_FOLDER");
        ret.put("fileName", fileName);
        ret.put("mimeType", mime);
        ret.put("sizeBytes", bytes.length);
        ret.put("lastModified", bestFile.lastModified());
        ret.put("base64Data", base64Data);
        return ret;
    }

    private void startPhoneListenerInternal() {
        if (listenerStarted || !hasPhonePermission()) return;
        TelephonyManager tm = (TelephonyManager) getContext().getSystemService(Context.TELEPHONY_SERVICE);
        if (tm == null) return;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                registerModernTelephonyCallback(tm);
            } else {
                registerLegacyPhoneListener(tm);
            }
            listenerStarted = true;
        } catch (Exception ignored) {
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.S)
    private void registerModernTelephonyCallback(TelephonyManager tm) {
        CallStateCallback cb = new CallStateCallback();
        this.telephonyCallback = cb;
        tm.registerTelephonyCallback(getContext().getMainExecutor(), cb);
    }

    @RequiresApi(api = Build.VERSION_CODES.S)
    private class CallStateCallback extends TelephonyCallback implements TelephonyCallback.CallStateListener {
        @Override
        public void onCallStateChanged(int state) {
            handleCallStateTransition(state);
        }
    }

    @SuppressWarnings("deprecation")
    private void registerLegacyPhoneListener(TelephonyManager tm) {
        legacyPhoneStateListener = new PhoneStateListener() {
            @Override
            public void onCallStateChanged(int state, String phoneNumber) {
                handleCallStateTransition(state);
            }
        };
        tm.listen(legacyPhoneStateListener, PhoneStateListener.LISTEN_CALL_STATE);
    }

    private void handleCallStateTransition(int newState) {
        if (newState == TelephonyManager.CALL_STATE_OFFHOOK || newState == TelephonyManager.CALL_STATE_RINGING) {
            if (lastCallState == TelephonyManager.CALL_STATE_IDLE) {
                activeCallStateStartMs = System.currentTimeMillis();
                activeCallIncoming = newState == TelephonyManager.CALL_STATE_RINGING;
            }
            lastCallState = newState;
            return;
        }

        if (newState == TelephonyManager.CALL_STATE_IDLE &&
            (lastCallState == TelephonyManager.CALL_STATE_OFFHOOK || lastCallState == TelephonyManager.CALL_STATE_RINGING)) {
            lastCallState = TelephonyManager.CALL_STATE_IDLE;
            JSObject callFromApp = hasCallLogPermission() ? null : takeCallFromApp();

            // Delay slightly so Android writes the finished call entry to CallLog.Calls
            Runnable look = () -> ioExecutor.execute(() -> {
                // Behind another screen the popup asks, and the app looks again when it is opened
                if (hasCallLogPermission() && !CallPopup.appVisible) return;
                JSObject payload = callFromApp != null ? callFromApp : queryLatestUnprocessedCall();
                if (payload != null) {
                    prefs().edit().putString(KEY_PENDING_CALL_JSON, payload.toString()).apply();
                    notifyListeners("callEnded", payload, true);
                }
            });
            mainHandler.postDelayed(look, 1500L);
            // Slow phones write it later. A call that was already asked about is not asked again
            if (hasCallLogPermission()) mainHandler.postDelayed(look, 4500L);
        } else {
            lastCallState = newState;
        }
    }

    /** Without the call log only a call that staff start from the app is known. One tap on Call is one call: the next one may be private. */
    private JSObject takeCallFromApp() {
        SharedPreferences p = prefs();
        String leadId = p.getString(KEY_ACTIVE_LEAD_ID, null);
        String phone = p.getString(KEY_ACTIVE_LEAD_PHONE, null);
        long tappedMs = p.getLong(KEY_ACTIVE_LEAD_STARTED_MS, 0L);
        long startMs = activeCallStateStartMs;
        if (activeCallIncoming || tappedMs == 0L || startMs - tappedMs > DIAL_WITHIN_MS || phone == null || phone.isBlank()) return null;

        p.edit().remove(KEY_ACTIVE_LEAD_ID).remove(KEY_ACTIVE_LEAD_PHONE).remove(KEY_ACTIVE_LEAD_STARTED_MS).apply();
        long endMs = System.currentTimeMillis();
        return buildCallPayload("android-fallback-" + startMs, leadId, phone, "OUTGOING", Math.max(1L, (endMs - startMs) / 1000L), startMs, endMs);
    }

    private JSObject queryLatestUnprocessedCall() {
        long now = System.currentTimeMillis();
        SharedPreferences p = prefs();
        String lastProcessedId = p.getString(KEY_LAST_PROCESSED_CALL_ID, "");
        String activeLeadId = p.getString(KEY_ACTIVE_LEAD_ID, null);
        String activeLeadPhone = p.getString(KEY_ACTIVE_LEAD_PHONE, null);
        long activeLeadStartedMs = p.getLong(KEY_ACTIVE_LEAD_STARTED_MS, 0L);
        boolean activeContextFresh = activeLeadStartedMs > 0 && (now - activeLeadStartedMs) <= 4L * 60L * 60L * 1000L;

        if (hasCallLogPermission()) {
            Cursor cursor = null;
            try {
                String[] projection = new String[] {
                    CallLog.Calls._ID,
                    CallLog.Calls.NUMBER,
                    CallLog.Calls.TYPE,
                    CallLog.Calls.DATE,
                    CallLog.Calls.DURATION
                };
                cursor = getContext().getContentResolver().query(
                    CallLog.Calls.CONTENT_URI,
                    projection,
                    null,
                    null,
                    CallLog.Calls.DATE + " DESC"
                );

                if (cursor != null && cursor.moveToFirst()) {
                    int checked = 0;
                    do {
                        String rowId = cursor.getString(0);
                        String number = cursor.getString(1);
                        int type = cursor.getInt(2);
                        long dateMs = cursor.getLong(3);
                        long durationSec = cursor.getLong(4);

                        long endedMs = dateMs + (durationSec * 1000L);
                        boolean recentEnough = (now - endedMs) <= 5L * 60L * 1000L || (now - dateMs) <= 5L * 60L * 1000L;
                        String deviceCallId = callId(rowId, dateMs);

                        if (recentEnough && dateMs >= callLogSinceMs() && !deviceCallId.equals(lastProcessedId)) {
                            String direction = mapCallType(type);
                            String matchedLeadId = null;
                            if (activeContextFresh && phonesMatch(number, activeLeadPhone)) {
                                matchedLeadId = activeLeadId;
                            }

                            p.edit().putString(KEY_LAST_PROCESSED_CALL_ID, deviceCallId).apply();
                            return buildCallPayload(deviceCallId, matchedLeadId, number, direction, durationSec, dateMs, endedMs);
                        }
                        checked++;
                    } while (cursor.moveToNext() && checked < 5);
                }
            } catch (Exception ignored) {
            } finally {
                if (cursor != null) {
                    cursor.close();
                }
            }
        }

        return null;
    }

    private JSObject buildCallPayload(
        String deviceCallId,
        String leadId,
        String phoneNumber,
        String direction,
        long durationSeconds,
        long startedAtMs,
        long endedAtMs
    ) {
        JSObject obj = new JSObject();
        obj.put("deviceCallId", deviceCallId);
        if (leadId != null && !leadId.isBlank()) {
            obj.put("leadId", leadId);
        }
        obj.put("phoneNumber", phoneNumber != null ? phoneNumber : "");
        obj.put("direction", direction);
        obj.put("durationSeconds", durationSeconds);
        obj.put("startedAtMs", startedAtMs);
        obj.put("endedAtMs", endedAtMs);
        obj.put("startedAt", toIsoString(startedAtMs));
        obj.put("endedAt", toIsoString(endedAtMs));
        return obj;
    }

    /** The phone's own row number starts again on a new or reset phone, so the start time is part of the id. */
    static String callId(String rowId, long startedMs) {
        return "android-call-" + rowId + "-" + startedMs;
    }

    static String mapCallType(int type) {
        if (type == CallLog.Calls.OUTGOING_TYPE) return "OUTGOING";
        if (type == CallLog.Calls.INCOMING_TYPE || type == CallLog.Calls.ANSWERED_EXTERNALLY_TYPE) return "INCOMING";
        return "MISSED";
    }

    static String toIsoString(long ms) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date(ms));
    }

    static boolean phonesMatch(String a, String b) {
        String da = normalizeLastDigits(a, 7);
        String db = normalizeLastDigits(b, 7);
        return da.length() >= 7 && db.length() >= 7 && da.equals(db);
    }

    private static String digitsOnly(String input) {
        if (input == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (Character.isDigit(c)) sb.append(c);
        }
        return sb.toString();
    }

    private static String normalizeLastDigits(String input, int count) {
        String d = digitsOnly(input);
        if (d.length() <= count) return d;
        return d.substring(d.length() - count);
    }

    private void collectAudioFiles(DocumentFile dir, List<DocumentFile> out, int depth, int limit) {
        if (dir == null || out.size() >= limit) return;
        try {
            DocumentFile[] children = dir.listFiles();
            if (children == null) return;
            for (DocumentFile f : children) {
                if (out.size() >= limit) break;
                if (f.isDirectory()) {
                    if (depth < 1) {
                        collectAudioFiles(f, out, depth + 1, limit);
                    }
                } else if (isAudioFile(f)) {
                    out.add(f);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private boolean isAudioFile(DocumentFile file) {
        String mime = file.getType();
        if (mime != null && mime.startsWith("audio/")) return true;
        String name = file.getName();
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        return lower.endsWith(".mp3")
            || lower.endsWith(".m4a")
            || lower.endsWith(".amr")
            || lower.endsWith(".aac")
            || lower.endsWith(".wav")
            || lower.endsWith(".3gp")
            || lower.endsWith(".ogg")
            || lower.endsWith(".opus");
    }

    private String inferAudioMimeType(String fileName) {
        String lower = fileName.toLowerCase(Locale.US);
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".amr")) return "audio/amr";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".3gp")) return "audio/3gpp";
        if (lower.endsWith(".ogg") || lower.endsWith(".opus")) return "audio/ogg";
        return "audio/mp4";
    }

    private byte[] readBytes(ContentResolver cr, Uri uri) throws Exception {
        try (InputStream is = cr.openInputStream(uri)) {
            if (is == null) return null;
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] data = new byte[16384];
            int nRead;
            long total = 0;
            while ((nRead = is.read(data, 0, data.length)) != -1) {
                total += nRead;
                if (total > MAX_RECORDING_BYTES) return null;
                buffer.write(data, 0, nRead);
            }
            return buffer.toByteArray();
        } catch (OutOfMemoryError oom) {
            System.gc();
            return null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        try {
            TelephonyManager tm = (TelephonyManager) getContext().getSystemService(Context.TELEPHONY_SERVICE);
            if (tm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && telephonyCallback != null) {
                    tm.unregisterTelephonyCallback(telephonyCallback);
                } else if (legacyPhoneStateListener != null) {
                    tm.listen(legacyPhoneStateListener, PhoneStateListener.LISTEN_NONE);
                }
            }
        } catch (Exception ignored) {
        }
        ioExecutor.shutdownNow();
    }
}

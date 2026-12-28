package com.ssasaleshub.crm;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import org.json.JSONObject;

/** The small "Log Call Outcome" sheet that opens over the screen after a call with a lead. */
public class CallStatusActivity extends Activity {

    private static final int[] OPTION_IDS = {
        R.id.status_connected, R.id.status_missed, R.id.status_not_answered, R.id.status_busy, R.id.status_switched_off, R.id.status_voicemail,
    };
    private static final String[] OPTION_VALUES = { "CONNECTED", "MISSED", "NOT_ANSWERED", "BUSY", "SWITCHED_OFF", "VOICEMAIL" };

    private String deviceCallId;
    private String status;
    private EditText notes;
    private TextView error;
    private Button save;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_call_status);
        notes = findViewById(R.id.call_notes);
        error = findViewById(R.id.call_error);
        save = findViewById(R.id.call_save);

        // Stay above the navigation bar and the keyboard
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.call_root), (view, insets) -> {
            Insets space = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            view.setPadding(space.left, space.top, space.right, 0);
            findViewById(R.id.call_sheet).setPadding(0, 0, 0, space.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        for (int i = 0; i < OPTION_IDS.length; i++) {
            String value = OPTION_VALUES[i];
            findViewById(OPTION_IDS[i]).setOnClickListener(v -> pick(value));
        }
        findViewById(R.id.call_close).setOnClickListener(v -> finish());
        findViewById(R.id.call_skip).setOnClickListener(v -> finish());
        save.setOnClickListener(v -> save());
        show(getIntent());
    }

    /** Another call ended while this one was still open. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String next = intent.getStringExtra(CallPopup.EXTRA_DEVICE_CALL_ID);
        if (deviceCallId != null && !deviceCallId.equals(next) && !CallPopup.isAnswered(this, deviceCallId)) {
            CallPopup.notifyAbout(this, unanswered());
        }
        setIntent(intent);
        show(intent);
    }

    private void show(Intent call) {
        deviceCallId = call.getStringExtra(CallPopup.EXTRA_DEVICE_CALL_ID);
        if (deviceCallId == null || CallPopup.isAnswered(this, deviceCallId)) {
            finish();
            return;
        }
        CallPopup.shownCallId = deviceCallId;
        CallPopup.cancelNotification(this, deviceCallId);
        String phone = call.getStringExtra(CallPopup.EXTRA_PHONE);
        String name = CallPopup.nameOf(call);
        String direction = call.getStringExtra(CallPopup.EXTRA_DIRECTION);
        int seconds = call.getIntExtra(CallPopup.EXTRA_DURATION, 0);
        ((TextView) findViewById(R.id.call_person)).setText(name.equals(phone) ? phone : name + " · " + phone);
        ((TextView) findViewById(R.id.call_direction)).setText(direction);
        ((TextView) findViewById(R.id.call_duration)).setText(seconds < 60 ? seconds + "s" : (seconds / 60) + "m " + (seconds % 60) + "s");
        notes.setText(call.getStringExtra(CallPopup.EXTRA_NOTES));
        error.setVisibility(View.GONE);
        save.setEnabled(true);
        // A call from the client shows only its one outcome, in the first place
        String clientStatus = CallPopup.clientCallStatus(direction);
        boolean missed = "MISSED".equals(clientStatus);
        findViewById(R.id.status_connected).setVisibility(missed ? View.GONE : View.VISIBLE);
        findViewById(R.id.status_missed).setVisibility(missed ? View.VISIBLE : View.GONE);
        findViewById(R.id.status_not_answered).setVisibility(clientStatus == null ? View.VISIBLE : View.INVISIBLE);
        findViewById(R.id.call_more_options).setVisibility(clientStatus == null ? View.VISIBLE : View.GONE);
        pick(clientStatus != null ? clientStatus : call.getStringExtra(CallPopup.EXTRA_STATUS));
    }

    private void pick(String value) {
        status = value;
        for (int i = 0; i < OPTION_IDS.length; i++) {
            findViewById(OPTION_IDS[i]).setSelected(OPTION_VALUES[i].equals(value));
        }
    }

    private void save() {
        String id = deviceCallId;
        String callLogId = getIntent().getStringExtra(CallPopup.EXTRA_CALL_LOG_ID);
        String text = notes.getText().toString().trim();
        String picked = status;
        save.setEnabled(false);
        error.setVisibility(View.GONE);
        new Thread(() -> {
            boolean saved = false;
            try {
                JSONObject body = new JSONObject().put("status", picked);
                if (!text.isEmpty()) body.put("notes", text);
                CallPopup.send(this, "PATCH", "api/call-logs/" + callLogId, body);
                CallPopup.markAnswered(this, id);
                CallPopup.cancelNotification(this, id);
                saved = true;
            } catch (Exception ignored) {
            }
            boolean ok = saved;
            runOnUiThread(() -> {
                if (!id.equals(deviceCallId)) return;
                if (ok) {
                    Toast.makeText(this, "Call status saved", Toast.LENGTH_SHORT).show();
                    finish();
                } else {
                    save.setEnabled(true);
                    error.setVisibility(View.VISIBLE);
                }
            });
        }).start();
    }

    /** The same call with what staff already typed, to open again from the notification. */
    private Intent unanswered() {
        return new Intent(getIntent()).putExtra(CallPopup.EXTRA_STATUS, status).putExtra(CallPopup.EXTRA_NOTES, notes.getText().toString());
    }

    @Override
    protected void onResume() {
        super.onResume();
        CallPopup.shownCallId = deviceCallId;
    }

    /** Closed or skipped: not asked again. Marked here, before the app behind it can look for calls. */
    @Override
    protected void onPause() {
        super.onPause();
        if (isFinishing() && deviceCallId != null) CallPopup.markAnswered(this, deviceCallId);
    }

    @Override
    protected void onStop() {
        super.onStop();
        CallPopup.shownCallId = null;
        if (isFinishing()) return;
        // Staff went to another screen: keep a reminder with what they typed
        if (deviceCallId != null && !CallPopup.isAnswered(this, deviceCallId)) CallPopup.notifyAbout(this, unanswered());
        finishAndRemoveTask();
    }
}

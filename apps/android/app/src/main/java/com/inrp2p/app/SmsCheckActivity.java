package com.inrp2p.app;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.widget.Button;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * ADR 0036: Bhai waits for the bank's SMS for one deal. A deal page on this phone opens it
 * ({@code inrp2p://sms-check?ref=…&amount=…&back=/…}); it asks Google Play services to watch for the next SMS
 * (SMS User Consent — no permission to read messages at all), again every five minutes for half an hour. When one
 * arrives Android asks the person whether this app may see it; allowed, that one message goes back to the deal page on
 * the app's own host, in the address fragment, where it is read on the phone. Nothing is sent anywhere from here.
 */
public class SmsCheckActivity extends Activity {
    private static final long WATCH_MS = 30 * 60 * 1000L;
    private static final int CONSENT = 4101;
    private static final int ASK_NOTIFY = 4102;
    private static final String CHANNEL = "bank_sms";
    private static final int NOTE_ID = 36;
    private static final Pattern REF = Pattern.compile("^[A-Za-z0-9-]{3,48}$");
    private static final Pattern AMOUNT = Pattern.compile("^\\d{1,13}(\\.\\d{1,2})?$");
    private static final Pattern BACK = Pattern.compile("^/[A-Za-z0-9/_.%-]{0,300}$");

    private final Handler clock = new Handler(Looper.getMainLooper());
    private String ref;
    private String amount;
    private String back;
    private long until;
    private boolean resumed;
    private boolean watching;
    private boolean registered;
    private Intent pendingConsent;
    private TextView status;
    private Button stop;
    private String statusFormat;

    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction())) return;
            Bundle extras = intent.getExtras();
            if (extras == null) return;
            Status result = parcel(extras, SmsRetriever.EXTRA_STATUS, Status.class);
            if (result == null) return;
            if (result.getStatusCode() == CommonStatusCodes.SUCCESS) {
                Intent consent = parcel(extras, SmsRetriever.EXTRA_CONSENT_INTENT, Intent.class);
                if (consent == null || !fromPlayServices(consent)) return;
                if (resumed) {
                    askConsent(consent);
                } else {
                    pendingConsent = consent;
                    notifyArrived();
                }
            } else if (result.getStatusCode() == CommonStatusCodes.TIMEOUT) {
                // Five minutes with no SMS: watch again, until the half hour is over.
                if (watching && System.currentTimeMillis() < until) arm();
            }
        }
    };

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            long left = until - System.currentTimeMillis();
            if (left <= 0) {
                expire();
                return;
            }
            long seconds = left / 1000;
            status.setText(String.format(Locale.ROOT, statusFormat, String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60)));
            clock.postDelayed(this, 1000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (!readRequest(getIntent())) {
            finish();
            return;
        }
        setContentView(R.layout.activity_sms_check);
        status = findViewById(R.id.sms_status);
        stop = findViewById(R.id.sms_stop);
        ((TextView) findViewById(R.id.sms_amount)).setText(rupees(amount));
        ((TextView) findViewById(R.id.sms_deal)).setText(getString(R.string.smsDeal, ref));
        stop.setOnClickListener(v -> {
            if (watching) {
                finish();
            } else {
                start();
            }
        });

        // Sent by Google Play services, so exported — and only from a sender holding its permission.
        IntentFilter filter = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
        ContextCompat.registerReceiver(this, receiver, filter, SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED);
        registered = true;
        // So the SMS can be offered while the person is in their bank app: asked once, in context.
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
        }
        start();
    }

    /** The deal it watches for: a reference, an amount in rupees, and the page on the app's host to go back to. */
    private boolean readRequest(Intent intent) {
        Uri data = intent.getData();
        if (data == null || !"inrp2p".equals(data.getScheme()) || !"sms-check".equals(data.getHost())) return false;
        String r = data.getQueryParameter("ref");
        String a = data.getQueryParameter("amount");
        String b = data.getQueryParameter("back");
        if (r == null || a == null || b == null || !REF.matcher(r).matches() || !AMOUNT.matcher(a).matches() || !BACK.matcher(b).matches() || b.startsWith("//")) return false;
        ref = r;
        amount = a;
        back = b;
        return true;
    }

    private void start() {
        watching = true;
        until = System.currentTimeMillis() + WATCH_MS;
        statusFormat = getString(R.string.smsWatching);
        stop.setText(R.string.smsStop);
        arm();
        clock.removeCallbacks(tick);
        clock.post(tick);
    }

    private void arm() {
        SmsRetriever.getClient(this).startSmsUserConsent(null);
    }

    private void expire() {
        watching = false;
        clock.removeCallbacks(tick);
        status.setText(R.string.smsStopped);
        stop.setText(R.string.smsAgain);
    }

    /** Only Google Play services' own consent screen, and one that grants no access to anything. */
    private boolean fromPlayServices(Intent consent) {
        ComponentName name = consent.resolveActivity(getPackageManager());
        int grants = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        return name != null && "com.google.android.gms".equals(name.getPackageName()) && (consent.getFlags() & grants) == 0;
    }

    private void askConsent(Intent consent) {
        pendingConsent = null;
        cancelNote();
        startActivityForResult(consent, CONSENT);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != CONSENT) return;
        String message = resultCode == RESULT_OK && data != null ? data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE) : null;
        if (message != null && !message.isEmpty()) {
            backToDeal(message);
        } else if (watching) {
            // Not that one (or not allowed): keep watching for the bank's.
            statusFormat = getString(R.string.smsNotThatOne);
            arm();
        }
    }

    /** The deal page again, on the app's own host, with the one message in its fragment: read there, never sent. */
    private void backToDeal(String message) {
        String fragment = Base64.encodeToString(message.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        Uri page = Uri.parse("https://" + getString(R.string.hostName) + back + "#bank-sms=" + fragment);
        Intent open = new Intent(Intent.ACTION_VIEW, page, this, LauncherActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(open);
        finish();
    }

    private void notifyArrived() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.smsChannel), NotificationManager.IMPORTANCE_HIGH));
        }
        Intent self = new Intent(this, SmsCheckActivity.class).setData(getIntent().getData()).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        PendingIntent tap = PendingIntent.getActivity(this, NOTE_ID, self, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder note = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        note.setSmallIcon(R.drawable.ic_notification)
            .setColor(getColor(R.color.orange))
            .setContentTitle(getString(R.string.smsArrivedTitle))
            .setContentText(getString(R.string.smsArrivedBody, rupees(amount)))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE);
        try {
            manager.notify(NOTE_ID, note.build());
        } catch (SecurityException ignored) {
            // No permission to notify: the consent is asked as soon as the person comes back here.
        }
    }

    private void cancelNote() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(NOTE_ID);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Back from the notification: the same deal, so nothing to re-read; the consent is asked on resume.
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (pendingConsent != null) askConsent(pendingConsent);
    }

    @Override
    protected void onPause() {
        resumed = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        clock.removeCallbacks(tick);
        if (registered) unregisterReceiver(receiver);
        cancelNote();
        super.onDestroy();
    }

    private static String rupees(String amount) {
        NumberFormat format = NumberFormat.getCurrencyInstance(new Locale("en", "IN"));
        format.setMinimumFractionDigits(2);
        format.setMaximumFractionDigits(2);
        return format.format(new BigDecimal(amount));
    }

    @SuppressWarnings("deprecation")
    private static <T extends android.os.Parcelable> T parcel(Bundle extras, String key, Class<T> type) {
        if (Build.VERSION.SDK_INT >= 33) return extras.getParcelable(key, type);
        Object value = extras.get(key);
        return type.isInstance(value) ? type.cast(value) : null;
    }
}

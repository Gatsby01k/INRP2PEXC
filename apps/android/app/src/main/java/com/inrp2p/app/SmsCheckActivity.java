package com.inrp2p.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.widget.Button;
import android.widget.TextView;

import com.google.android.gms.auth.api.phone.SmsRetriever;

import java.lang.ref.WeakReference;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.Locale;

/**
 * ADR 0036: Bhai waits for the bank's SMS for one deal. A deal page on this phone opens it
 * ({@code inrp2p://sms-check?ref=…&amount=…&back=/trades/…}); it asks Google Play services to offer the next SMS
 * (SMS User Consent — no permission to read messages at all), again every five minutes for half an hour
 * ({@link SmsConsentReceiver}). When one arrives Android asks the person whether this app may see it; allowed, that one
 * message goes back to that deal's page on the app's own host, in the address fragment, where it is read on the phone.
 * Nothing is sent anywhere from here.
 *
 * The watch itself is {@link SmsWatch}, kept on the phone: a turn of the screen, or Android closing the app while the
 * person is in their bank's app, does not lose the countdown or the SMS — the notification brings them back to it.
 */
public class SmsCheckActivity extends Activity {
    private static final int CONSENT = 4101;
    private static final int ASK_NOTIFY = 4102;
    private static final String CHANNEL = "bank_sms";
    private static final int NOTE_ID = 36;
    private static final String EXTRA_CONSENT = "com.inrp2p.app.extra.SMS_CONSENT";
    private static final String EXTRA_TOKEN = "com.inrp2p.app.extra.SMS_TOKEN";

    /** The watcher in front of the person: an SMS is offered to it at once. */
    private static WeakReference<SmsCheckActivity> inFront = new WeakReference<>(null);
    /** The watcher still open behind another app: it asks as soon as it is back in front. */
    private static WeakReference<SmsCheckActivity> open = new WeakReference<>(null);

    private final Handler clock = new Handler(Looper.getMainLooper());
    private SmsWatch watch;
    private boolean resumed;
    private boolean asking;
    private boolean handedBack;
    private Intent pendingConsent;
    private CounterLayout counter;
    private TextView status;
    private Button stop;
    private int statusText = R.string.smsWatching;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (watch == null) return;
            long left = watch.until - System.currentTimeMillis();
            if (left <= 0) {
                showStopped();
                return;
            }
            long seconds = left / 1000;
            // The time is on Bhai's visor, as while a deal waits on the site; and in the line under the amount.
            String time = String.format(Locale.ROOT, "%02d:%02d", seconds / 60, seconds % 60);
            counter.setLights(time);
            status.setText(getString(statusText, time));
            status.setActivated(true);
            clock.postDelayed(this, 1000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_sms_check);
        counter = findViewById(R.id.sms_counter);
        status = findViewById(R.id.sms_status);
        stop = findViewById(R.id.sms_stop);
        if (!take(getIntent(), savedInstanceState != null)) {
            finish();
            return;
        }
        open = new WeakReference<>(this);
        stop.setOnClickListener(v -> {
            if (watch != null && watch.live()) {
                finish();
            } else {
                restart();
            }
        });
        // So the SMS can be offered while the person is in their bank's app: asked once, in context.
        if (savedInstanceState == null && Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
        }
    }

    /**
     * What an intent asks of the watcher. From the deal page: a new watch for that deal. From the app's own notification
     * (it carries the watch's token): the same watch, with the SMS that arrived. Back after Android closed the app: the
     * same watch, where it was. Anything else is not a request this app acts on.
     */
    private boolean take(Intent intent, boolean restoring) {
        Uri data = intent.getData();
        if (data == null || !"inrp2p".equals(data.getScheme()) || !"sms-check".equals(data.getHost())) return false;
        String ref = data.getQueryParameter("ref");
        String amount = data.getQueryParameter("amount");
        String back = data.getQueryParameter("back");
        if (!SmsWatch.valid(ref, amount, back)) return false;

        SmsWatch kept = SmsWatch.load(this);
        boolean sameDeal = kept != null && kept.sameDeal(ref);
        String token = stringExtra(intent, EXTRA_TOKEN);
        boolean fromOurNotification = sameDeal && token != null && token.equals(kept.token);
        if (fromOurNotification || (restoring && sameDeal)) {
            watch = kept;
            if (fromOurNotification) {
                Intent consent = consentExtra(intent);
                if (consent != null && fromPlayServices(this, consent)) pendingConsent = consent;
            }
        } else {
            watch = SmsWatch.start(this, ref, amount, back, data.getQueryParameter("nonce"));
            statusText = R.string.smsWatching;
            arm();
        }
        ((TextView) findViewById(R.id.sms_amount)).setText(rupees(watch.amount));
        // The slip's number is the end of the deal's reference, as on the site; heard, it is the whole of it.
        TextView deal = findViewById(R.id.sms_deal);
        deal.setText(watch.ref.substring(watch.ref.lastIndexOf('-') + 1));
        deal.setContentDescription(getString(R.string.smsDeal, watch.ref));
        if (watch.live()) {
            stop.setText(R.string.smsStop);
            clock.removeCallbacks(tick);
            clock.post(tick);
        } else {
            showStopped();
        }
        return true;
    }

    /** Watch again, for another half hour, after the last one ran out. */
    private void restart() {
        watch = SmsWatch.start(this, watch.ref, watch.amount, watch.back, watch.nonce);
        statusText = R.string.smsWatching;
        stop.setText(R.string.smsStop);
        arm();
        clock.removeCallbacks(tick);
        clock.post(tick);
    }

    private void arm() {
        SmsRetriever.getClient(this).startSmsUserConsent(null);
    }

    private void showStopped() {
        clock.removeCallbacks(tick);
        counter.setLights("00:00");
        status.setText(R.string.smsStopped);
        status.setActivated(false);
        stop.setText(R.string.smsAgain);
    }

    /**
     * An SMS has come for the watch on this phone. The watcher in front asks at once; one still open behind the bank's
     * app asks when it is back; and the person is told, so they come back to it — from anywhere, even after Android
     * closed the app.
     */
    static void offer(Context context, SmsWatch watch, Intent consent) {
        SmsCheckActivity front = inFront.get();
        if (front != null && front.resumed && front.watching(watch)) {
            front.askConsent(consent);
            return;
        }
        SmsCheckActivity behind = open.get();
        if (behind != null && !behind.isFinishing() && behind.watching(watch)) behind.pendingConsent = consent;
        notifyArrived(context, watch, consent);
    }

    private boolean watching(SmsWatch other) {
        return watch != null && watch.token.equals(other.token);
    }

    /** Only Google Play services' own consent screen, and one that grants no access to anything. */
    static boolean fromPlayServices(Context context, Intent consent) {
        ComponentName name = consent.resolveActivity(context.getPackageManager());
        int grants = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION;
        return name != null && "com.google.android.gms".equals(name.getPackageName()) && (consent.getFlags() & grants) == 0;
    }

    // The consent screen comes from Google Play services and is checked to be its own (fromPlayServices) first.
    @SuppressLint("UnsafeIntentLaunch")
    private void askConsent(Intent consent) {
        pendingConsent = null;
        if (asking) return;
        cancelNote(this);
        try {
            asking = true;
            startActivityForResult(consent, CONSENT);
        } catch (ActivityNotFoundException | SecurityException e) {
            asking = false;
            if (watch != null && watch.live()) arm();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != CONSENT) return;
        asking = false;
        String message = resultCode == RESULT_OK && data != null ? data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE) : null;
        if (message != null && !message.isEmpty()) {
            backToDeal(message);
        } else if (watch != null && watch.live()) {
            // Not that one (or not allowed): keep watching for the bank's.
            statusText = R.string.smsNotThatOne;
            arm();
        }
    }

    /** The deal page again, on the app's own host, with the one message in its fragment: read there, never sent. */
    private void backToDeal(String message) {
        handedBack = true;
        SmsWatch.clear(this);
        cancelNote(this);
        String fragment = Base64.encodeToString(message.getBytes(StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        // The page's nonce goes back with the message: the page reads only the SMS its own watch asked for.
        String nonce = watch.nonce != null ? "&n=" + watch.nonce : "";
        Uri page = Uri.parse("https://" + getString(R.string.hostName) + watch.back + "#bank-sms=" + fragment + nonce);
        Intent deal = new Intent(Intent.ACTION_VIEW, page, this, LauncherActivity.class);
        deal.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(deal);
        finish();
    }

    private static void notifyArrived(Context context, SmsWatch watch, Intent consent) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, context.getString(R.string.smsChannel), NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription(context.getString(R.string.smsChannelDescription));
            manager.createNotificationChannel(channel);
        }
        Uri request = new Uri.Builder()
            .scheme("inrp2p")
            .authority("sms-check")
            .appendQueryParameter("ref", watch.ref)
            .appendQueryParameter("amount", watch.amount)
            .appendQueryParameter("back", watch.back)
            .build();
        Intent back = new Intent(Intent.ACTION_VIEW, request, context, SmsCheckActivity.class)
            .putExtra(EXTRA_TOKEN, watch.token)
            .putExtra(EXTRA_CONSENT, consent)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, NOTE_ID, back, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder note = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, CHANNEL) : new Notification.Builder(context);
        note.setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.orange))
            .setContentTitle(context.getString(R.string.smsArrivedTitle))
            .setContentText(context.getString(R.string.smsArrivedBody, rupees(watch.amount)))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_MESSAGE);
        if (Build.VERSION.SDK_INT >= 26) {
            // Gone when the watch is: an SMS offered after it ran out would be a deal already over.
            note.setTimeoutAfter(Math.max(1000L, watch.until - System.currentTimeMillis()));
        } else {
            note.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }
        try {
            manager.notify(NOTE_ID, note.build());
        } catch (SecurityException ignored) {
            // No permission to notify: a watcher still open asks as soon as the person comes back to it.
        }
    }

    private static void cancelNote(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(NOTE_ID);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // The notification (same watch, now with its SMS) or the deal page again (a new watch). Anything else changes
        // nothing: the watch on screen goes on.
        if (take(intent, false)) setIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        inFront = new WeakReference<>(this);
        if (pendingConsent != null) askConsent(pendingConsent);
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (inFront.get() == this) inFront.clear();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        clock.removeCallbacks(tick);
        // Left by the person (Back, Stop watching): the watch ends with it. Closed by Android, it goes on.
        SmsWatch kept = isFinishing() && !handedBack ? SmsWatch.load(this) : null;
        if (kept != null && watching(kept)) {
            SmsWatch.clear(this);
            cancelNote(this);
        }
        if (open.get() == this) open.clear();
        super.onDestroy();
    }

    /**
     * A deal's rupees as its slip prints them: in lakhs, the paise only where there are some. The sign is put here: an
     * older Android writes a space after it.
     */
    private static String rupees(String amount) {
        BigDecimal value = new BigDecimal(amount);
        int paise = value.stripTrailingZeros().scale() > 0 ? 2 : 0;
        NumberFormat format = NumberFormat.getNumberInstance(new Locale("en", "IN"));
        format.setMinimumFractionDigits(paise);
        format.setMaximumFractionDigits(paise);
        return "₹" + format.format(value);
    }

    /** An extra of an intent that may come from another app: a malformed one is the same as none. */
    private static String stringExtra(Intent intent, String key) {
        try {
            return intent.getStringExtra(key);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static Intent consentExtra(Intent intent) {
        try {
            Bundle extras = intent.getExtras();
            return extras == null ? null : SmsConsentReceiver.parcel(extras, EXTRA_CONSENT, Intent.class);
        } catch (RuntimeException e) {
            return null;
        }
    }
}

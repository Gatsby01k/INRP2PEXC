package com.inrp2p.app;

import android.app.Activity;
import android.app.ActivityOptions;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;

import java.lang.ref.WeakReference;

/**
 * ADR 0047: the incoming call from Bhai, over the lock screen. It says what the site's note says — who took your price,
 * for how much, by when — and has two answers: Answer opens the page the note is about (the note's own tap, so the site
 * decides where), Later stops the ringing and leaves the note in the shade. It rings by its notification
 * ({@link BhaiCall}); this screen only shows it, and leaves when the ringing does.
 */
public class IncomingCallActivity extends Activity {
    private static WeakReference<IncomingCallActivity> open = new WeakReference<>(null);

    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable timeUp = this::finish;

    /** The call left the screen some other way (answered from the banner, put off, its note opened). */
    static void close() {
        IncomingCallActivity screen = open.get();
        if (screen != null) screen.runOnUiThread(screen::finish);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_call);
        // The frame is round, and so is what shows of him inside it.
        findViewById(R.id.call_portrait).setClipToOutline(true);
        findViewById(R.id.call_answer).setOnClickListener((View v) -> answer());
        findViewById(R.id.call_later).setOnClickListener((View v) -> BhaiCall.hangUp(this));
        open = new WeakReference<>(this);
        show(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        show(intent);
    }

    @Override
    protected void onDestroy() {
        clock.removeCallbacks(timeUp);
        if (open.get() == this) open = new WeakReference<>(null);
        super.onDestroy();
    }

    private void show(Intent intent) {
        if (BhaiCall.ACTION_ANSWER.equals(intent.getAction())) {
            answer();
            return;
        }
        ((TextView) findViewById(R.id.call_title)).setText(intent.getStringExtra(BhaiCall.EXTRA_TITLE));
        TextView text = findViewById(R.id.call_text);
        String body = intent.getStringExtra(BhaiCall.EXTRA_TEXT);
        text.setText(body);
        text.setVisibility(body == null || body.isEmpty() ? View.GONE : View.VISIBLE);
        // The screen leaves with the ringing: an unanswered call is a note in the shade, not a screen left on.
        long left = intent.getLongExtra(BhaiCall.EXTRA_UNTIL, 0L) - System.currentTimeMillis();
        clock.removeCallbacks(timeUp);
        clock.postDelayed(timeUp, Math.max(1_000L, Math.min(BhaiCall.RING_MS, left)));
    }

    /** Answer: past the lock screen first, so the deal's page is not opened behind it. */
    private void answer() {
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        if (Build.VERSION.SDK_INT >= 26 && keyguard != null && keyguard.isKeyguardLocked()) {
            keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    openDeal();
                }
            });
            return;
        }
        openDeal();
    }

    private void openDeal() {
        PendingIntent tap = Build.VERSION.SDK_INT >= 33
            ? getIntent().getParcelableExtra(BhaiCall.EXTRA_OPEN, PendingIntent.class)
            : legacyTap();
        BhaiCall.hangUp(this);
        boolean sent = false;
        if (tap != null) {
            try {
                if (Build.VERSION.SDK_INT >= 34) {
                    // This screen is in front, so what the note's tap opens may come to the front too.
                    ActivityOptions options = ActivityOptions.makeBasic();
                    options.setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
                    tap.send(this, 0, null, null, null, null, options.toBundle());
                } else {
                    tap.send();
                }
                sent = true;
            } catch (PendingIntent.CanceledException e) {
                sent = false;
            }
        }
        // The note is gone already (opened elsewhere): the Exchange still shows what the call was about.
        if (!sent) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.launchUrl) + "exchange")).setPackage(getPackageName()));
        finish();
    }

    @SuppressWarnings("deprecation")
    private PendingIntent legacyTap() {
        return getIntent().getParcelableExtra(BhaiCall.EXTRA_OPEN);
    }
}

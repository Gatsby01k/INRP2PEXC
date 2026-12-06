package com.inrp2p.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Person;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import com.google.androidbrowserhelper.trusted.NotificationUtils;

/**
 * ADR 0047: Bhai calls. A deal that needs this person's answer on a clock — another client took their price, the price
 * they waited for is held, it is their turn to pay, a trader has a new order — arrives as the site's own notification
 * with a tag that says so, and the phone rings for it: an incoming call over the lock screen, or a call banner with
 * Answer and Later while the phone is in use.
 *
 * The call is a second notification beside the site's note, on a channel of its own ("Calls from Bhai"), so a person
 * who does not want to be rung turns that one channel off in Android's settings and still gets every note. It rings for
 * {@link #RING_MS} and then leaves; the note stays. Answering sends the note's own tap, so the site opens the page the
 * note is about.
 */
final class BhaiCall {
    /** The site's mark of a call, inside the notification's tag (`CALL_PREFIX` in packages/notifications/src/calls.ts). */
    static final String MARK = "bhai-call:";
    static final String ACTION_ANSWER = "com.inrp2p.app.action.CALL_ANSWER";
    static final String ACTION_LATER = "com.inrp2p.app.action.CALL_LATER";
    static final String EXTRA_TITLE = "com.inrp2p.app.extra.CALL_TITLE";
    static final String EXTRA_TEXT = "com.inrp2p.app.extra.CALL_TEXT";
    static final String EXTRA_OPEN = "com.inrp2p.app.extra.CALL_OPEN";
    static final String EXTRA_UNTIL = "com.inrp2p.app.extra.CALL_UNTIL";
    /** How long the phone rings before the call gives way to its note. */
    static final long RING_MS = 45_000L;

    private static final String CHANNEL = "bhai_calls";
    private static final String NOTE_TAG = "bhai-call";
    private static final int NOTE_ID = 47;
    private static final String STORE = "bhai_call";
    private static final String KEY_RINGING = "ringing";

    private BhaiCall() {
    }

    static boolean isCall(String platformTag) {
        return platformTag != null && platformTag.contains(MARK);
    }

    /**
     * Shows the site's note under a call: the same note on the same channel, but leaving its alert to its group — which
     * is how Android spells "no sound, no banner". The library's own way of showing it insists on both, so the call
     * shows this one itself. False when it could not, and the note has to go out the ordinary way.
     */
    static boolean quietNote(Context context, String platformTag, int platformId, Notification note, String channelName) {
        if (Build.VERSION.SDK_INT < 26) return false;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return false;
        // The channel the library shows the site's notes on, made if this is the first of them.
        NotificationUtils.createNotificationChannel(context, channelName);
        NotificationChannel channel = null;
        for (NotificationChannel c : manager.getNotificationChannels()) {
            if (channelName.contentEquals(c.getName()) && (channel == null || c.getImportance() > channel.getImportance())) channel = c;
        }
        if (channel == null || channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        Notification.Builder b = Notification.Builder.recoverBuilder(context, note).setChannelId(channel.getId());
        if (note.getGroup() == null) b.setGroup("bhai-call-note");
        b.setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY);
        manager.notify(platformTag, platformId, b.build());
        return true;
    }

    /** Rings for the site's note: what it says is what the caller says. False when this phone does not let it ring. */
    static boolean ring(Context context, String platformTag, Notification note) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, context.getString(R.string.callChannel), NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription(context.getString(R.string.callChannelDescription));
            channel.setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[] {0, 700, 500, 700, 500, 700, 500, 700});
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(channel);
            // The person turned calls off in Android's settings: the note alone is told, with its own sound.
            if (manager.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        CharSequence title = note.extras == null ? null : note.extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence text = note.extras == null ? null : note.extras.getCharSequence(Notification.EXTRA_TEXT);
        if (title == null || title.length() == 0) title = context.getString(R.string.callFallbackTitle);
        long until = System.currentTimeMillis() + RING_MS;

        Intent screen = new Intent(context, IncomingCallActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            .putExtra(EXTRA_TITLE, title.toString())
            .putExtra(EXTRA_TEXT, text == null ? "" : text.toString())
            .putExtra(EXTRA_UNTIL, until);
        if (note.contentIntent != null) screen.putExtra(EXTRA_OPEN, note.contentIntent);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent full = PendingIntent.getActivity(context, NOTE_ID, screen, flags);
        PendingIntent answer = PendingIntent.getActivity(context, NOTE_ID + 1, new Intent(screen).setAction(ACTION_ANSWER), flags);
        PendingIntent later = PendingIntent.getBroadcast(context, NOTE_ID + 2, new Intent(context, CallReceiver.class).setAction(ACTION_LATER), flags);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, CHANNEL) : new Notification.Builder(context);
        b.setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.orange))
            // A call's banner has one line under the caller's name: what the call is about. Its figures are the note's.
            .setContentTitle(context.getString(R.string.callFrom))
            .setContentText(title)
            .setCategory(Notification.CATEGORY_CALL)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setShowWhen(false)
            .setLargeIcon(Icon.createWithResource(context, R.drawable.bhai_wave))
            .setContentIntent(full)
            .setFullScreenIntent(full, true);
        if (Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(RING_MS);
        else b.setPriority(Notification.PRIORITY_MAX).setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)).setVibrate(new long[] {0, 700, 500, 700, 500, 700});
        if (Build.VERSION.SDK_INT >= 31) {
            Person bhai = new Person.Builder()
                .setName(context.getString(R.string.callFrom))
                .setIcon(Icon.createWithResource(context, R.drawable.bhai_wave))
                .setImportant(true)
                .build();
            b.setStyle(Notification.CallStyle.forIncomingCall(bhai, later, answer));
        } else {
            b.addAction(new Notification.Action.Builder(null, context.getString(R.string.callLater), later).build());
            b.addAction(new Notification.Action.Builder(null, context.getString(R.string.callAnswer), answer).build());
        }
        Notification call = b.build();
        // A call rings until it is answered, put off, or its time is up — not once.
        call.flags |= Notification.FLAG_INSISTENT;
        store(context).edit().putString(KEY_RINGING, platformTag).apply();
        manager.notify(NOTE_TAG, NOTE_ID, call);
        return true;
    }

    /** The site's note left the screen: the call for it, if it is the one ringing, stops. */
    static void stop(Context context, String platformTag) {
        String ringing = store(context).getString(KEY_RINGING, null);
        if (ringing != null && ringing.equals(platformTag)) hangUp(context);
    }

    /** Stops the ringing and takes the call off the screen; the site's note is left where it is. */
    static void hangUp(Context context) {
        store(context).edit().remove(KEY_RINGING).apply();
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.cancel(NOTE_TAG, NOTE_ID);
        IncomingCallActivity.close();
    }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }
}

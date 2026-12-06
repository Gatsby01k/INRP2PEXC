package com.inrp2p.app;

import android.Manifest;
import android.app.Notification;

import androidx.annotation.RequiresPermission;

/**
 * Lets the site's notifications appear as the app's own, under its name and icon (ADR 0035).
 *
 * ADR 0047: a notification the site marks as a call — its tag carries {@code bhai-call:} — also rings the phone as an
 * incoming call from Bhai ({@link BhaiCall}). The note itself is shown as every other, so it stays in the shade when the
 * call is missed; answering the call is tapping that note.
 */
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
    // The library's method asks its caller for the permission to post notifications, and answers false itself where
    // they are off. This one hands the note on to it, so it asks its caller for the same.
    @Override
    @RequiresPermission(Manifest.permission.POST_NOTIFICATIONS)
    public boolean onNotifyNotificationWithChannel(String platformTag, int platformId, Notification notification, String channelName) {
        if (BhaiCall.isCall(platformTag)) {
            // The call rings and the note comes in under it without a sound or a banner of its own: two banners would
            // cover each other, and Android lets an app make a noise once a second — the second would be the ringing.
            try {
                if (BhaiCall.ring(this, platformTag, notification)) {
                    if (BhaiCall.quietNote(this, platformTag, platformId, notification, channelName)) return true;
                    BhaiCall.hangUp(this);
                }
            } catch (RuntimeException e) {
                // A call that could not ring is still told: the note goes out as any other.
                BhaiCall.hangUp(this);
            }
        }
        return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
    }

    @Override
    public void onCancelNotification(String platformTag, int platformId) {
        super.onCancelNotification(platformTag, platformId);
        // The note was opened or closed — on this phone, or by the site: nobody is left to call.
        if (BhaiCall.isCall(platformTag)) BhaiCall.stop(this, platformTag);
    }
}
